import { spawn } from 'node:child_process';
import * as vscode from 'vscode';
import {
  LanguageClient,
  LanguageClientOptions,
  ServerOptions,
} from 'vscode-languageclient/node';

import { resolveActusCommand } from './actusCommand';
import { ActusCommandId, commandArguments, commandContributionId, commandEntries } from './commandModel';
import { ActusCommandPanel } from './commandPanel';
import { actusDocumentSelector } from './documentSelector';
import { ActusExtensionConfiguration, readActusConfiguration } from './extensionConfiguration';
import { SerialOperationQueue } from './lifecycleQueue';
import { initializationOptions } from './protocolContract';
import { ActusStatusView } from './statusView';
import { detectWorkspaceKind, hasDefaultEntry } from './workspaceState';

let client: LanguageClient | undefined;
const lifecycle = new SerialOperationQueue();

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel('Actus Language Server');
  const statusView = new ActusStatusView();
  const commandPanel = new ActusCommandPanel(async id => {
    await executeActusCommand(id, context, output);
    await refreshCommandContext(commandPanel);
  });
  context.subscriptions.push(statusView, vscode.window.createTreeView('actus.serverStatus', {
    treeDataProvider: statusView,
    showCollapseAll: false,
  }));
  context.subscriptions.push(commandPanel, vscode.window.registerWebviewViewProvider('actus.commands', commandPanel));
  context.subscriptions.push(output);
  context.subscriptions.push(vscode.commands.registerCommand(
    'actus.executeCommand',
    (id: ActusCommandId) => executeActusCommand(id, context, output),
  ));
  for (const entry of commandEntries()) {
    context.subscriptions.push(vscode.commands.registerCommand(
      commandContributionId(entry.id),
      async () => {
        await executeActusCommand(entry.id, context, output);
        await refreshCommandContext(commandPanel);
      },
    ));
  }
  const refreshWorkspace = () => refreshCommandContext(commandPanel);
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('actus')) {
        queueRestart(context, output, statusView, 'configuration changed');
      }
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      queueRestart(context, output, statusView, 'workspace folders changed');
    }),
    vscode.workspace.onDidGrantWorkspaceTrust(() => {
      queueRestart(context, output, statusView, 'workspace trust changed');
      void refreshWorkspace();
    }),
    vscode.workspace.onDidCreateFiles(refreshWorkspace),
    vscode.workspace.onDidDeleteFiles(refreshWorkspace),
    vscode.workspace.onDidRenameFiles(refreshWorkspace),
    vscode.window.onDidChangeActiveTextEditor(refreshWorkspace),
  );
  void refreshWorkspace();
  statusView.setSnapshot({
    state: 'starting',
    compilerPath: 'actus',
    target: 'host',
    detail: 'Preparing language server',
  });
  lifecycle.enqueue(() => startClient(context, output, statusView));
}

async function refreshCommandContext(commandPanel: ActusCommandPanel): Promise<void> {
  const root = readActusConfiguration().workspaceFolder?.uri.fsPath;
  const kind = await detectWorkspaceKind(root);
  const trusted = vscode.workspace.isTrusted;
  const project = trusted && kind === 'project';
  const empty = trusted && kind === 'empty';
  const activeDocument = vscode.window.activeTextEditor?.document;
  const activeActusSource = activeDocument?.languageId === 'actus' && activeDocument.uri.scheme === 'file';
  const sourceAvailable = activeActusSource || hasDefaultEntry(root);
  await vscode.commands.executeCommand('setContext', 'actus.workspace.kind', kind);
  await vscode.commands.executeCommand('setContext', 'actus.command.new.enabled', empty);
  await vscode.commands.executeCommand('setContext', 'actus.command.project.enabled', project);
  commandPanel.setState(kind, trusted, sourceAvailable);
}

async function executeActusCommand(
  id: ActusCommandId,
  context: vscode.ExtensionContext,
  output: vscode.OutputChannel,
): Promise<void> {
  if (!vscode.workspace.isTrusted) {
    void vscode.window.showWarningMessage('Actus commands require a trusted workspace.');
    return;
  }
  const configuration = readActusConfiguration();
  const workspaceKind = await detectWorkspaceKind(configuration.workspaceFolder?.uri.fsPath);
  if ((id === 'new' && workspaceKind !== 'empty') || (id !== 'new' && workspaceKind !== 'project')) {
    void vscode.window.showInformationMessage('This Actus command is unavailable in the current workspace.');
    return;
  }
  const activeDocument = vscode.window.activeTextEditor?.document;
  const sourcePath = activeDocument?.languageId === 'actus' && activeDocument.uri.scheme === 'file'
    ? activeDocument.uri.fsPath
    : undefined;
  if ((id === 'check' || id === 'build' || id === 'run') && !sourcePath && !hasDefaultEntry(configuration.workspaceFolder?.uri.fsPath)) {
    void vscode.window.showInformationMessage('Open an Actus source file or create src/main.act before running this command.');
    return;
  }
  const command = resolveActusCommand({
    configuredPath: configuration.compilerPath,
    workspaceRoot: configuration.workspaceFolder?.uri.fsPath,
    extensionPath: context.extensionPath,
    homeDirectory: process.env.HOME ?? process.env.USERPROFILE,
    platform: process.platform,
  });
  const args = commandArguments(id, sourcePath);
  output.show(true);
  output.appendLine(`$ ${command} ${args.join(' ')}`);
  await runActusProcess(command, args, configuration.workspaceFolder?.uri.fsPath, output);
}

function runActusProcess(
  command: string,
  args: string[],
  cwd: string | undefined,
  output: vscode.OutputChannel,
): Promise<void> {
  return new Promise(resolve => {
    const child = spawn(command, args, { cwd, shell: false, stdio: ['ignore', 'pipe', 'pipe'] });
    child.stdout?.on('data', data => output.append(data.toString()));
    child.stderr?.on('data', data => output.append(data.toString()));
    child.on('error', error => {
      output.appendLine(`actus command failed to start: ${error.message}`);
      resolve();
    });
    child.on('close', code => {
      output.appendLine(`actus command exited with status ${code ?? 'unknown'}`);
      resolve();
    });
  });
}

export function deactivate(): Thenable<void> {
  return lifecycle.enqueue(stopClient);
}

function queueRestart(
  context: vscode.ExtensionContext,
  output: vscode.OutputChannel,
  statusView: ActusStatusView,
  reason: string,
): void {
  lifecycle.enqueue(async () => {
    output.appendLine(`restarting Actus language server: ${reason}`);
    await stopClient();
    await startClient(context, output, statusView);
  });
}

async function startClient(
  context: vscode.ExtensionContext,
  output: vscode.OutputChannel,
  statusView: ActusStatusView,
): Promise<void> {
  const configuration = readActusConfiguration();
  if (!vscode.workspace.isTrusted) {
    statusView.setSnapshot({
      state: 'unavailable',
      compilerPath: configuration.compilerPath,
      target: configuration.target,
      detail: 'Workspace trust is required',
    });
    output.appendLine('Actus language server unavailable in an untrusted workspace');
    return;
  }
  statusView.setSnapshot({
    state: 'starting',
    compilerPath: configuration.compilerPath,
    target: configuration.target,
    detail: 'Starting compiler-backed server',
  });
  const nextClient = createClient(context, configuration, output);
  client = nextClient;
  try {
    await nextClient.start();
    statusView.setSnapshot({
      state: 'ready',
      compilerPath: configuration.compilerPath,
      target: configuration.target,
      detail: 'Compiler-backed features are available',
    });
  } catch (error) {
    if (client === nextClient) {
      client = undefined;
    }
    statusView.setSnapshot({
      state: 'unavailable',
      compilerPath: configuration.compilerPath,
      target: configuration.target,
      detail: `Server start failed: ${String(error)}`,
    });
    output.appendLine(`failed to start Actus language server: ${String(error)}`);
  }
}

async function stopClient(): Promise<void> {
  const activeClient = client;
  client = undefined;
  if (activeClient) {
    await activeClient.stop();
  }
}

function createClient(
  context: vscode.ExtensionContext,
  configuration: ActusExtensionConfiguration,
  output: vscode.OutputChannel,
): LanguageClient {
  const command = resolveActusCommand({
    configuredPath: configuration.compilerPath,
    workspaceRoot: configuration.workspaceFolder?.uri.fsPath,
    extensionPath: context.extensionPath,
    homeDirectory: process.env.HOME ?? process.env.USERPROFILE,
    platform: process.platform,
  });
  const serverOptions: ServerOptions = async () => {
    const child = spawn(command, ['lsp'], {
      cwd: configuration.workspaceFolder?.uri.fsPath,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    child.stderr?.on('data', data => output.appendLine(data.toString().trimEnd()));
    child.on('error', error => output.appendLine(`failed to start ${command}: ${error.message}`));
    child.on('exit', (code, signal) => output.appendLine(`actus lsp exited: code=${code} signal=${signal}`));
    output.appendLine(`starting ${command} lsp for ${configuration.target}`);
    return child;
  };
  const clientOptions: LanguageClientOptions = {
    documentSelector: actusDocumentSelector(),
    initializationOptions: initializationOptions(configuration.target),
    workspaceFolder: configuration.workspaceFolder,
    outputChannelName: 'Actus Language Server',
    synchronize: { configurationSection: 'actus' },
  };
  return new LanguageClient('actusLsp', 'Actus Language Server', serverOptions, clientOptions);
}

import { spawn } from 'node:child_process';
import * as vscode from 'vscode';
import {
  LanguageClient,
  LanguageClientOptions,
  ServerOptions,
} from 'vscode-languageclient/node';

import { ActusCommandId, commandArguments, commandContributionId, commandEntries, isActusCommandId } from './commands/commandModel';
import { ActusCommandPanel } from './commands/commandPanel';
import { ActusPackagesPanel, PACKAGES_VIEW_ID } from './packages/packagesPanel';
import { publishArguments, publishPackagePrefill } from './packages/manifestModel';
import { validatePackageName } from './packages/registryUrlModel';
import { readFile } from 'node:fs/promises';
import * as path from 'node:path';
import type { ActusCommandResult } from './commands/commandExecution';
import { actusDocumentSelector } from './documentSelector';
import { ActusExtensionConfiguration, readActusConfiguration } from './extensionConfiguration';
import { SerialOperationQueue } from './lifecycleQueue';
import { initializationOptions } from './protocolContract';
import { ActusStatusView } from './statusView';
import { runActusCommand } from './commands/commandExecution';
import { detectWorkspaceKind, hasDefaultEntry } from './commands/workspaceState';
import { ActusCommandFeedback } from './ui/editor-feedback/commandFeedback';
import { validateLanguageServerContract } from './compatibility/packageContract';
import { ACTUS_EXPLAIN_SCHEME, ActusExplainProvider } from './diagnostics/explainProvider';
import { ActusOwnershipPanel, OWNERSHIP_GRAPH_VIEW_ID } from './ownership/ownershipPanel';
import { ActusTaskProvider } from './tasks/actusTaskProvider';
import { ACTUS_TASK_TYPE } from './tasks/taskDefinitions';
import { ActusTestController } from './testing/actusTestController';
import { ActusStatusBar } from './ui/statusBar';
import { copyMcpConfig, runNewProjectWizard } from './commands/projectWizard';
import { ActusMcpServers, registerActusMcpServers } from './mcp/mcpServerProvider';
import {
  checkActusToolchainVersion,
  ensureActusToolchain,
  resolveWorkingActusCommand,
  runGuidedToolchainInstall,
} from './toolchain/toolchainManager';

let client: LanguageClient | undefined;
let mcpServers: ActusMcpServers | undefined;
const lifecycle = new SerialOperationQueue();

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel('Actus Language Server');
  const diagnostics = vscode.languages.createDiagnosticCollection('actus');
  const statusView = new ActusStatusView();
  const statusBar = new ActusStatusBar();
  const commandFeedback = new ActusCommandFeedback();
  const explainProvider = new ActusExplainProvider();
  const ownershipPanel = new ActusOwnershipPanel(() => client);
  const commandPanel = new ActusCommandPanel(context.extensionUri, async id => {
    commandPanel.setBusy(id);
    try {
      await executeActusCommand(id, context, output, diagnostics, commandFeedback);
    } finally {
      commandPanel.setBusy(undefined);
      await refreshCommandContext(commandPanel);
    }
  });
  const packagesPanel = new ActusPackagesPanel(
    () => resolveWorkingActusCommand(context, readActusConfiguration(), output),
    output,
    () => void refreshCommandContext(commandPanel),
  );
  mcpServers = registerActusMcpServers(() => resolveWorkingActusCommand(context, readActusConfiguration(), output));
  if (mcpServers) {
    context.subscriptions.push(mcpServers);
  }
  context.subscriptions.push(diagnostics, statusView, commandFeedback, vscode.window.createTreeView('actus.serverStatus', {
    treeDataProvider: statusView,
    showCollapseAll: false,
  }));
  context.subscriptions.push(commandPanel, vscode.window.registerWebviewViewProvider('actus.commands', commandPanel));
  context.subscriptions.push(packagesPanel, vscode.window.registerWebviewViewProvider(PACKAGES_VIEW_ID, packagesPanel));
  context.subscriptions.push(output);
  context.subscriptions.push(vscode.commands.registerCommand(
    'actus.executeCommand',
    async (id?: unknown) => {
      let resolvedId: ActusCommandId | undefined = isActusCommandId(id) ? id : undefined;
      if (!resolvedId) {
        const picked = await vscode.window.showQuickPick(
          commandEntries().map(entry => ({
            label: entry.label,
            description: entry.description,
            id: entry.id,
          })),
          { placeHolder: 'Select an Actus CLI command to run' },
        );
        resolvedId = picked?.id;
      }
      if (!resolvedId) {
        return undefined;
      }
      return executeActusCommand(resolvedId, context, output, diagnostics, commandFeedback);
    },
  ));
  context.subscriptions.push(
    statusBar,
    vscode.tasks.registerTaskProvider(ACTUS_TASK_TYPE, new ActusTaskProvider(context)),
    new ActusTestController(context),
    ownershipPanel,
    vscode.window.registerWebviewViewProvider(OWNERSHIP_GRAPH_VIEW_ID, ownershipPanel, {
      webviewOptions: { retainContextWhenHidden: true },
    }),
    vscode.commands.registerCommand('actus.showOwnershipGraph', async () => {
      await vscode.commands.executeCommand('workbench.view.extension.actusOwnership');
      await ownershipPanel.refreshNow();
    }),
    vscode.commands.registerCommand('actus.createProject', async () => {
      const command = resolveWorkingActusCommand(context, readActusConfiguration(), output);
      await runNewProjectWizard(command, output);
    }),
    vscode.commands.registerCommand('actus.copyMcpConfig', async () => {
      const command = resolveWorkingActusCommand(context, readActusConfiguration(), output);
      await copyMcpConfig(command);
    }),
    vscode.commands.registerCommand('actus.openQuickMenu', () =>
      statusBar.openQuickMenu({
        onRestartServer: () => queueRestart(context, output, statusView, statusBar, 'manual restart'),
        onShowOwnershipGraph: () => void vscode.commands.executeCommand('actus.showOwnershipGraph'),
        onCheckToolchain: () => void vscode.commands.executeCommand('actus.checkToolchainVersion'),
        onCopyMcpConfig: () => void vscode.commands.executeCommand('actus.copyMcpConfig'),
      }),
    ),
    explainProvider,
    vscode.workspace.registerTextDocumentContentProvider(ACTUS_EXPLAIN_SCHEME, explainProvider),
    vscode.languages.registerCodeActionsProvider(
      actusDocumentSelector(),
      explainProvider,
      { providedCodeActionKinds: [vscode.CodeActionKind.QuickFix] },
    ),
    vscode.commands.registerCommand('actus.explainDiagnostic', async (code?: string) => {
      const configuration = readActusConfiguration();
      const command = resolveWorkingActusCommand(context, configuration, output);
      await explainProvider.explainDiagnostic(command, configuration.workspaceFolder?.uri.fsPath, code);
    }),
    vscode.commands.registerCommand('actus.installToolchain', async () => {
      const installed = await runGuidedToolchainInstall(context, readActusConfiguration(), output);
      if (installed) {
        queueRestart(context, output, statusView, statusBar, 'toolchain installed or updated');
      }
    }),
    vscode.commands.registerCommand('actus.checkToolchainVersion', () =>
      checkActusToolchainVersion(context, readActusConfiguration(), output, () => {
        queueRestart(context, output, statusView, statusBar, 'toolchain updated');
      }),
    ),
  );
  for (const entry of commandEntries()) {
    context.subscriptions.push(vscode.commands.registerCommand(
      commandContributionId(entry.id),
      async () => {
        commandPanel.setBusy(entry.id);
        try {
          await executeActusCommand(entry.id, context, output, diagnostics, commandFeedback);
        } finally {
          commandPanel.setBusy(undefined);
          await refreshCommandContext(commandPanel);
        }
      },
    ));
  }
  const refreshWorkspace = () => refreshCommandContext(commandPanel);
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('actus')) {
        queueRestart(context, output, statusView, statusBar, 'configuration changed');
      }
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      queueRestart(context, output, statusView, statusBar, 'workspace folders changed');
    }),
    vscode.workspace.onDidGrantWorkspaceTrust(() => {
      queueRestart(context, output, statusView, statusBar, 'workspace trust changed');
      void refreshWorkspace();
    }),
    vscode.workspace.onDidCreateFiles(refreshWorkspace),
    vscode.workspace.onDidDeleteFiles(refreshWorkspace),
    vscode.workspace.onDidRenameFiles(refreshWorkspace),
    vscode.window.onDidChangeActiveTextEditor(editor => {
      void refreshWorkspace();
      ownershipPanel.scheduleRefresh(50);
      ownershipPanel.syncCursor(editor);
    }),
    vscode.window.onDidChangeTextEditorSelection(event => {
      ownershipPanel.syncCursor(event.textEditor);
    }),
    vscode.workspace.onDidChangeTextDocument(event => {
      if (event.document.languageId === 'actus') {
        ownershipPanel.scheduleRefresh(250);
      }
    }),
    vscode.workspace.onDidSaveTextDocument(document => {
      if (document.languageId === 'actus') {
        ownershipPanel.scheduleRefresh(50);
      }
    }),
  );
  void refreshWorkspace();
  statusView.setSnapshot({
    state: 'starting',
    compilerPath: 'actus',
    target: 'host',
    detail: 'Preparing language server',
  });
  lifecycle.enqueue(async () => {
    await startClient(context, output, statusView, statusBar);
    ownershipPanel.scheduleRefresh(100);
  });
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
  diagnostics: vscode.DiagnosticCollection,
  feedback: ActusCommandFeedback,
): Promise<ActusCommandResult | undefined> {
  if (!vscode.workspace.isTrusted) {
    void vscode.window.showWarningMessage('Actus commands require a trusted workspace.');
    return undefined;
  }
  const configuration = readActusConfiguration();
  const workspaceKind = await detectWorkspaceKind(configuration.workspaceFolder?.uri.fsPath);
  if (id !== 'version' && ((id === 'new' && workspaceKind !== 'empty') || (id !== 'new' && workspaceKind !== 'project'))) {
    void vscode.window.showInformationMessage('This Actus command is unavailable in the current workspace.');
    return undefined;
  }
  const activeDocument = vscode.window.activeTextEditor?.document;
  const sourcePath = activeDocument?.languageId === 'actus' && activeDocument.uri.scheme === 'file'
    ? activeDocument.uri.fsPath
    : undefined;
  if ((id === 'check' || id === 'build' || id === 'run') && !sourcePath && !hasDefaultEntry(configuration.workspaceFolder?.uri.fsPath)) {
    void vscode.window.showInformationMessage('Open an Actus source file or create src/main.act before running this command.');
    return undefined;
  }
  const command = resolveWorkingActusCommand(context, configuration, output);
  let args = commandArguments(id, sourcePath, configuration.profile);
  if (id === 'publish') {
    const packageName = await askPublishPackage(configuration.workspaceFolder?.uri.fsPath);
    if (!packageName) return undefined;
    args = publishArguments(packageName);
  }
  diagnostics.clear();
  output.show(true);
  output.appendLine(`\n$ ${command} ${args.join(' ')}`);
  const result = await runActusCommand({
    command,
    args,
    cwd: configuration.workspaceFolder?.uri.fsPath,
    onOutput: (_, chunk) => output.append(chunk),
  });
  const grouped = new Map<string, vscode.Diagnostic[]>();
  for (const diagnostic of result.diagnostics) {
    const line = Math.max(0, diagnostic.line - 1);
    const column = Math.max(0, diagnostic.column - 1);
    const range = new vscode.Range(line, column, line, column + 1);
    const entries = grouped.get(diagnostic.filePath) ?? [];
    entries.push(new vscode.Diagnostic(
      range,
      `${diagnostic.code}: ${diagnostic.message}`,
      vscode.DiagnosticSeverity.Error,
    ));
    grouped.set(diagnostic.filePath, entries);
  }
  for (const [filePath, entries] of grouped) {
    diagnostics.set(vscode.Uri.file(filePath), entries);
  }
  output.appendLine(`actus command exited with status ${result.exitCode ?? 'unknown'} (${result.durationMs} ms)`);
  if (result.exitCode === 0) {
    feedback.show(vscode.window.activeTextEditor, `✓ Actus ${id} succeeded`);
  } else if (id === 'fmt-check') {
    feedback.show(vscode.window.activeTextEditor, '⚠ Actus formatting differs');
  } else {
    feedback.show(vscode.window.activeTextEditor, `✕ Actus ${id} failed`);
  }
  return result;
}

async function askPublishPackage(root: string | undefined): Promise<string | undefined> {
  let prefill = '';
  try {
    prefill = root ? publishPackagePrefill(await readFile(path.join(root, 'Actus.toml'), 'utf8')) : '';
  } catch {
    prefill = '';
  }
  return vscode.window.showInputBox({
    title: 'Publish to the registry',
    prompt: 'Enter <owner>/<name> of the package to publish',
    value: prefill,
    placeHolder: 'owner/name',
    validateInput: validatePackageName,
  });
}

export function deactivate(): Thenable<void> {
  return lifecycle.enqueue(stopClient);
}

function queueRestart(
  context: vscode.ExtensionContext,
  output: vscode.OutputChannel,
  statusView: ActusStatusView,
  statusBar: ActusStatusBar,
  reason: string,
): void {
  mcpServers?.refresh();
  lifecycle.enqueue(async () => {
    output.appendLine(`restarting Actus language server: ${reason}`);
    await stopClient();
    await startClient(context, output, statusView, statusBar);
  });
}

async function startClient(
  context: vscode.ExtensionContext,
  output: vscode.OutputChannel,
  statusView: ActusStatusView,
  statusBar: ActusStatusBar,
): Promise<void> {
  const configuration = readActusConfiguration();
  const reportStatus = (
    state: 'starting' | 'ready' | 'unavailable',
    compilerPath: string,
    detail: string,
    version?: string,
  ) => {
    statusView.setSnapshot({ state, compilerPath, target: configuration.target, detail });
    statusBar.update({ state, version, profile: configuration.profile, target: configuration.target, detail });
  };
  if (!vscode.workspace.isTrusted) {
    reportStatus('unavailable', configuration.compilerPath, 'Workspace trust is required');
    output.appendLine('Actus language server unavailable in an untrusted workspace');
    return;
  }
  reportStatus('starting', configuration.compilerPath, 'Resolving Actus toolchain');
  const toolchain = await ensureActusToolchain(context, configuration, output);
  if (!toolchain.available) {
    reportStatus('unavailable', toolchain.command, 'Actus compiler not found — run "Actus: Install / Update Toolchain"');
    return;
  }
  reportStatus('starting', toolchain.command, 'Starting compiler-backed server');
  const nextClient = createClient(toolchain.command, configuration, output);
  client = nextClient;
  try {
    await nextClient.start();
    const compatibilityError = validateLanguageServerContract(nextClient.initializeResult);
    if (compatibilityError) {
      await nextClient.stop();
      if (client === nextClient) {
        client = undefined;
      }
      reportStatus('unavailable', toolchain.command, compatibilityError);
      output.appendLine(`Actus language server compatibility check failed: ${compatibilityError}`);
      return;
    }
    const serverVersion = nextClient.initializeResult?.serverInfo?.version;
    reportStatus('ready', toolchain.command, 'Compiler-backed features are available', serverVersion);
  } catch (error) {
    if (client === nextClient) {
      client = undefined;
    }
    reportStatus('unavailable', toolchain.command, `Server start failed: ${String(error)}`);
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
  command: string,
  configuration: ActusExtensionConfiguration,
  output: vscode.OutputChannel,
): LanguageClient {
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
    initializationOptions: initializationOptions(configuration.target, configuration.profile),
    workspaceFolder: configuration.workspaceFolder,
    outputChannelName: 'Actus Language Server',
    synchronize: { configurationSection: 'actus' },
  };
  return new LanguageClient('actusLsp', 'Actus Language Server', serverOptions, clientOptions);
}

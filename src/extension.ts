import { spawn } from 'node:child_process';
import * as vscode from 'vscode';
import {
  LanguageClient,
  LanguageClientOptions,
  ServerOptions,
} from 'vscode-languageclient/node';

import { ActusCommandId, commandArguments, commandContributionId, commandEntries } from './commands/commandModel';
import { ActusCommandPanel } from './commands/commandPanel';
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
import {
  checkActusToolchainVersion,
  ensureActusToolchain,
  resolveWorkingActusCommand,
  runGuidedToolchainInstall,
} from './toolchain/toolchainManager';

let client: LanguageClient | undefined;
const lifecycle = new SerialOperationQueue();

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel('Actus Language Server');
  const diagnostics = vscode.languages.createDiagnosticCollection('actus');
  const statusView = new ActusStatusView();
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
  context.subscriptions.push(diagnostics, statusView, commandFeedback, vscode.window.createTreeView('actus.serverStatus', {
    treeDataProvider: statusView,
    showCollapseAll: false,
  }));
  context.subscriptions.push(commandPanel, vscode.window.registerWebviewViewProvider('actus.commands', commandPanel));
  context.subscriptions.push(output);
  context.subscriptions.push(vscode.commands.registerCommand(
    'actus.executeCommand',
    (id: ActusCommandId) => executeActusCommand(id, context, output, diagnostics, commandFeedback),
  ));
  context.subscriptions.push(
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
        queueRestart(context, output, statusView, 'toolchain installed or updated');
      }
    }),
    vscode.commands.registerCommand('actus.checkToolchainVersion', () =>
      checkActusToolchainVersion(context, readActusConfiguration(), output, () => {
        queueRestart(context, output, statusView, 'toolchain updated');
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
    await startClient(context, output, statusView);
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
  const args = commandArguments(id, sourcePath);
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
    detail: 'Resolving Actus toolchain',
  });
  const toolchain = await ensureActusToolchain(context, configuration, output);
  if (!toolchain.available) {
    statusView.setSnapshot({
      state: 'unavailable',
      compilerPath: toolchain.command,
      target: configuration.target,
      detail: 'Actus compiler not found — run "Actus: Install / Update Toolchain"',
    });
    return;
  }
  statusView.setSnapshot({
    state: 'starting',
    compilerPath: toolchain.command,
    target: configuration.target,
    detail: 'Starting compiler-backed server',
  });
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
      statusView.setSnapshot({
        state: 'unavailable',
        compilerPath: toolchain.command,
        target: configuration.target,
        detail: compatibilityError,
      });
      output.appendLine(`Actus language server compatibility check failed: ${compatibilityError}`);
      return;
    }
    statusView.setSnapshot({
      state: 'ready',
      compilerPath: toolchain.command,
      target: configuration.target,
      detail: 'Compiler-backed features are available',
    });
  } catch (error) {
    if (client === nextClient) {
      client = undefined;
    }
    statusView.setSnapshot({
      state: 'unavailable',
      compilerPath: toolchain.command,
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
    initializationOptions: initializationOptions(configuration.target, configuration.profile, configuration.features),
    workspaceFolder: configuration.workspaceFolder,
    outputChannelName: 'Actus Language Server',
    synchronize: { configurationSection: 'actus' },
  };
  return new LanguageClient('actusLsp', 'Actus Language Server', serverOptions, clientOptions);
}

import { spawn } from 'node:child_process';
import * as vscode from 'vscode';
import {
  LanguageClient,
  LanguageClientOptions,
  ServerOptions,
} from 'vscode-languageclient/node';

import { resolveActusCommand } from './actusCommand';
import { actusDocumentSelector } from './documentSelector';
import { ActusExtensionConfiguration, readActusConfiguration } from './extensionConfiguration';
import { SerialOperationQueue } from './lifecycleQueue';
import { initializationOptions } from './protocolContract';

let client: LanguageClient | undefined;
const lifecycle = new SerialOperationQueue();

export function activate(context: vscode.ExtensionContext): void {
  const output = vscode.window.createOutputChannel('Actus Language Server');
  context.subscriptions.push(output);
  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration(event => {
      if (event.affectsConfiguration('actus')) {
        queueRestart(context, output, 'configuration changed');
      }
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      queueRestart(context, output, 'workspace folders changed');
    }),
    vscode.workspace.onDidGrantWorkspaceTrust(() => {
      queueRestart(context, output, 'workspace trust changed');
    }),
  );
  lifecycle.enqueue(() => startClient(context, output));
}

export function deactivate(): Thenable<void> {
  return lifecycle.enqueue(stopClient);
}

function queueRestart(
  context: vscode.ExtensionContext,
  output: vscode.OutputChannel,
  reason: string,
): void {
  lifecycle.enqueue(async () => {
    output.appendLine(`restarting Actus language server: ${reason}`);
    await stopClient();
    await startClient(context, output);
  });
}

async function startClient(
  context: vscode.ExtensionContext,
  output: vscode.OutputChannel,
): Promise<void> {
  if (!vscode.workspace.isTrusted) {
    output.appendLine('Actus language server unavailable in an untrusted workspace');
    return;
  }
  const configuration = readActusConfiguration();
  const nextClient = createClient(context, configuration, output);
  client = nextClient;
  try {
    await nextClient.start();
  } catch (error) {
    if (client === nextClient) {
      client = undefined;
    }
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

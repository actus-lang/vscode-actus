import { spawn } from 'node:child_process';
import * as vscode from 'vscode';
import {
  LanguageClient,
  LanguageClientOptions,
  ServerOptions,
} from 'vscode-languageclient/node';

import { resolveActusCommand } from './actusCommand';
import { readActusConfiguration } from './extensionConfiguration';

let client: LanguageClient | undefined;

export function activate(context: vscode.ExtensionContext): void {
  const configuration = readActusConfiguration();
  const command = resolveActusCommand({
    configuredPath: configuration.compilerPath,
    workspaceRoot: configuration.workspaceFolder?.uri.fsPath,
    extensionPath: context.extensionPath,
    homeDirectory: process.env.HOME ?? process.env.USERPROFILE,
    platform: process.platform,
  });
  const output = vscode.window.createOutputChannel('Actus Language Server');
  context.subscriptions.push(output);
  const serverOptions: ServerOptions = async () => {
    const child = spawn(command, ['lsp'], {
      cwd: configuration.workspaceFolder?.uri.fsPath,
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    child.stderr?.on('data', data => output.appendLine(data.toString().trimEnd()));
    child.on('error', error => output.appendLine(`failed to start ${command}: ${error.message}`));
    child.on('exit', (code, signal) => output.appendLine(`actus lsp exited: code=${code} signal=${signal}`));
    output.appendLine(`starting ${command} lsp`);
    return child;
  };
  const clientOptions: LanguageClientOptions = {
    documentSelector: [{ scheme: 'file', language: 'actus' }],
    initializationOptions: { target: configuration.target },
    workspaceFolder: configuration.workspaceFolder,
    outputChannelName: 'Actus Language Server',
    synchronize: {
      configurationSection: 'actus',
    },
  };
  client = new LanguageClient('actusLsp', 'Actus Language Server', serverOptions, clientOptions);
  context.subscriptions.push(client);
  void client.start();
}

export function deactivate(): Thenable<void> | undefined {
  return client?.stop();
}

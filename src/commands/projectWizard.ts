import * as path from 'node:path';
import * as vscode from 'vscode';

import { runActusCommand } from './commandExecution';
import {
  buildMcpConfigSnippet,
  buildNewProjectArgs,
  validateProjectName,
  type ActusRuntimeKind,
} from './projectWizardModel';

export async function runNewProjectWizard(
  compilerCommand: string,
  output: vscode.OutputChannel,
): Promise<void> {
  const name = await vscode.window.showInputBox({
    title: 'Create New Actus Project',
    prompt: 'Enter the project name',
    placeHolder: 'my-actus-app',
    validateInput: validateProjectName,
  });
  if (!name) {
    return;
  }

  const runtimePick = await vscode.window.showQuickPick(
    [
      { label: 'std', description: 'Standard hosted runtime (filesystem, console, collections)' },
      { label: 'core', description: 'Freestanding core runtime (embedded / bare-metal)' },
    ],
    {
      title: 'Select Actus Runtime Profile',
      placeHolder: 'Choose std or core',
    },
  );
  if (!runtimePick) {
    return;
  }

  const folderUris = await vscode.window.showOpenDialog({
    canSelectFiles: false,
    canSelectFolders: true,
    canSelectMany: false,
    openLabel: 'Create Project Here',
    title: 'Select Parent Folder for New Actus Project',
  });
  const parentDir = folderUris?.[0]?.fsPath;
  if (!parentDir) {
    return;
  }

  const args = buildNewProjectArgs(name, runtimePick.label as ActusRuntimeKind);
  output.show(true);
  output.appendLine(`\n$ ${compilerCommand} ${args.join(' ')}`);
  const result = await runActusCommand({
    command: compilerCommand,
    args,
    cwd: parentDir,
    onOutput: (_, chunk) => output.append(chunk),
  });

  if (result.exitCode !== 0) {
    void vscode.window.showErrorMessage(
      `Failed to create Actus project "${name.trim()}" (exit ${result.exitCode ?? 'unknown'}).`,
    );
    return;
  }

  const projectPath = path.join(parentDir, name.trim());
  const action = await vscode.window.showInformationMessage(
    `Created Actus project "${name.trim()}".`,
    'Open in Current Window',
    'Open in New Window',
  );
  if (action === 'Open in Current Window') {
    await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(projectPath), false);
  } else if (action === 'Open in New Window') {
    await vscode.commands.executeCommand('vscode.openFolder', vscode.Uri.file(projectPath), true);
  }
}

export async function copyMcpConfig(compilerCommand: string): Promise<void> {
  const snippet = buildMcpConfigSnippet(compilerCommand);
  await vscode.env.clipboard.writeText(snippet);
  const action = await vscode.window.showInformationMessage(
    'Copied Actus MCP server configuration to clipboard.',
    'Preview JSON',
  );
  if (action === 'Preview JSON') {
    const doc = await vscode.workspace.openTextDocument({
      language: 'json',
      content: `${snippet}\n`,
    });
    await vscode.window.showTextDocument(doc, { preview: true });
  }
}

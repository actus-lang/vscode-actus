import * as vscode from 'vscode';

import { runActusCommand } from '../commands/commandExecution';
import { CatalogPackage, effectsText } from './catalogModel';
import { addArguments, addConfirmation } from './manifestModel';

/**
 * Asks for confirmation (the package, its version and its effects) and runs
 * `actus add <owner>/<name>` in the folder. Returns true when the compiler succeeded.
 */
export async function addPackageToProject(
  entry: CatalogPackage,
  folder: vscode.WorkspaceFolder,
  compilerCommand: string,
  output: vscode.OutputChannel,
): Promise<boolean> {
  const answer = await vscode.window.showWarningMessage(
    addConfirmation(entry.name, entry.version, effectsText(entry), folder.name),
    { modal: true },
    'Add',
  );
  if (answer !== 'Add') return false;
  const args = addArguments(entry.name);
  output.show(true);
  output.appendLine(`\n$ ${compilerCommand} ${args.join(' ')}`);
  const result = await runActusCommand({
    command: compilerCommand,
    args,
    cwd: folder.uri.fsPath,
    onOutput: (_, chunk) => output.append(chunk),
  });
  output.appendLine(`actus add exited with status ${result.exitCode ?? 'unknown'} (${result.durationMs} ms)`);
  if (result.exitCode === 0) {
    void vscode.window.showInformationMessage(`Added ${entry.name} ${entry.version} to ${folder.name}.`);
    return true;
  }
  void vscode.window.showErrorMessage(`actus add ${entry.name} failed (exit ${result.exitCode ?? 'unknown'}). See the Actus output.`);
  return false;
}

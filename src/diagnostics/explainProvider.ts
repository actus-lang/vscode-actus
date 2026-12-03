import * as vscode from 'vscode';

import { runActusCommand } from '../commands/commandExecution';
import {
  extractDiagnosticCode,
  normalizeDiagnosticCode,
  parseExplainOutput,
  renderExplainDocument,
} from './explainModel';

export const ACTUS_EXPLAIN_SCHEME = 'actus-explain';

export class ActusExplainProvider implements vscode.TextDocumentContentProvider, vscode.CodeActionProvider {
  private readonly onDidChangeEmitter = new vscode.EventEmitter<vscode.Uri>();
  private readonly cache = new Map<string, string>();
  readonly onDidChange = this.onDidChangeEmitter.event;

  provideTextDocumentContent(uri: vscode.Uri): string {
    return this.cache.get(uri.toString()) ?? `# ${uri.path}\n\nLoading explanation...`;
  }

  provideCodeActions(
    _document: vscode.TextDocument,
    _range: vscode.Range | vscode.Selection,
    context: vscode.CodeActionContext,
  ): vscode.CodeAction[] {
    const seen = new Set<string>();
    const actions: vscode.CodeAction[] = [];
    for (const diagnostic of context.diagnostics) {
      const code = extractDiagnosticCode(diagnostic.code, diagnostic.message);
      if (!code || seen.has(code)) {
        continue;
      }
      seen.add(code);
      const action = new vscode.CodeAction(
        `Explain Actus ${code}`,
        vscode.CodeActionKind.QuickFix,
      );
      action.diagnostics = [diagnostic];
      action.command = {
        command: 'actus.explainDiagnostic',
        title: `Explain Actus ${code}`,
        arguments: [code],
      };
      actions.push(action);
    }
    return actions;
  }

  async explainDiagnostic(
    compilerCommand: string,
    cwd: string | undefined,
    requestedCode?: string,
  ): Promise<void> {
    const code = await resolveCodeToExplain(requestedCode);
    if (!code) {
      return;
    }
    let result = await runActusCommand({
      command: compilerCommand,
      args: ['explain', code, '--format', 'json'],
      cwd,
    });
    if (result.exitCode !== 0) {
      result = await runActusCommand({
        command: compilerCommand,
        args: ['explain', code],
        cwd,
      });
    }
    if (result.exitCode !== 0) {
      const detail = (result.stderr || result.stdout).trim() || `exit code ${result.exitCode ?? 'unknown'}`;
      void vscode.window.showErrorMessage(`actus explain ${code} failed: ${detail}`);
      return;
    }
    const entry = parseExplainOutput(result.stdout, code);
    const content = renderExplainDocument(entry);
    const uri = vscode.Uri.parse(`${ACTUS_EXPLAIN_SCHEME}:/${code}.md`);
    this.cache.set(uri.toString(), content);
    this.onDidChangeEmitter.fire(uri);
    await vscode.commands.executeCommand('markdown.showPreviewToSide', uri);
  }

  dispose(): void {
    this.onDidChangeEmitter.dispose();
  }
}

async function resolveCodeToExplain(requestedCode?: string): Promise<string | undefined> {
  if (requestedCode) {
    const normalized = normalizeDiagnosticCode(requestedCode);
    if (normalized) {
      return normalized;
    }
  }
  const editor = vscode.window.activeTextEditor;
  if (editor) {
    const cursorLine = editor.selection.active.line;
    const diagnostics = vscode.languages.getDiagnostics(editor.document.uri);
    for (const diagnostic of diagnostics) {
      if (diagnostic.range.start.line <= cursorLine && cursorLine <= diagnostic.range.end.line) {
        const found = extractDiagnosticCode(diagnostic.code, diagnostic.message);
        if (found) {
          return found;
        }
      }
    }
  }
  const input = await vscode.window.showInputBox({
    title: 'Explain Actus Diagnostic',
    prompt: 'Enter an Actus diagnostic code (e.g. E1140)',
    placeHolder: 'E1140',
    validateInput: value =>
      normalizeDiagnosticCode(value) ? undefined : 'Expected a diagnostic code like E1140',
  });
  return input ? normalizeDiagnosticCode(input) : undefined;
}

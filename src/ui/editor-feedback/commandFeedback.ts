import * as vscode from 'vscode';

const FEEDBACK_DURATION_MS = 2000;

export class ActusCommandFeedback implements vscode.Disposable {
  private readonly decoration = vscode.window.createTextEditorDecorationType({
    before: {
      backgroundColor: 'rgba(46, 160, 67, 0.15)',
      border: '1px solid rgba(46, 160, 67, 0.45)',
      color: new vscode.ThemeColor('editor.foreground'),
      fontWeight: '600',
      margin: '0 10px 0 0',
    },
  });
  private editor: vscode.TextEditor | undefined;
  private timeout: NodeJS.Timeout | undefined;

  show(editor: vscode.TextEditor | undefined, message: string): void {
    this.clear();
    if (!editor || editor.document.languageId !== 'actus' || editor.document.lineCount === 0) return;
    this.editor = editor;
    editor.setDecorations(this.decoration, [{
      range: new vscode.Range(0, 0, 0, 0),
      renderOptions: { before: { contentText: message } },
    }]);
    this.timeout = setTimeout(() => this.clear(), FEEDBACK_DURATION_MS);
  }

  clear(): void {
    if (this.timeout) clearTimeout(this.timeout);
    this.timeout = undefined;
    if (this.editor) this.editor.setDecorations(this.decoration, []);
    this.editor = undefined;
  }

  dispose(): void {
    this.clear();
    this.decoration.dispose();
  }
}

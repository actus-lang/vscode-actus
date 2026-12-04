import * as path from 'node:path';
import * as vscode from 'vscode';
import type { LanguageClient } from 'vscode-languageclient/node';

import {
  buildOwnershipGraph,
  findBindingAtPosition,
  type LspRange,
  type OwnershipGraphSnapshot,
  type RawMemoryGraph,
  type RawSemanticModel,
} from './ownershipGraphModel';
import { renderOwnershipGraphHtml } from './ownershipGraphView';

export const OWNERSHIP_GRAPH_VIEW_ID = 'actus.ownershipGraph';

export class ActusOwnershipPanel implements vscode.WebviewViewProvider, vscode.Disposable {
  private view: vscode.WebviewView | undefined;
  private latestSnapshot: OwnershipGraphSnapshot | undefined;
  private activeDocumentUri: vscode.Uri | undefined;
  private refreshTimer: NodeJS.Timeout | undefined;
  private readonly highlightDecoration = vscode.window.createTextEditorDecorationType({
    backgroundColor: new vscode.ThemeColor('editor.findMatchHighlightBackground'),
    isWholeLine: false,
  });

  constructor(private readonly getClient: () => LanguageClient | undefined) {}

  resolveWebviewView(webviewView: vscode.WebviewView): void {
    this.view = webviewView;
    webviewView.webview.options = { enableScripts: true };
    webviewView.webview.html = renderOwnershipGraphHtml(webviewView.webview.cspSource);
    webviewView.webview.onDidReceiveMessage(message => {
      if (message?.type === 'ready' || message?.type === 'refresh') {
        void this.refreshNow();
      } else if (message?.type === 'reveal' && message.range) {
        void this.revealRange(message.range as LspRange);
      }
    });
    webviewView.onDidDispose(() => {
      if (this.view === webviewView) {
        this.view = undefined;
      }
    });
    void this.refreshNow();
  }

  scheduleRefresh(delayMs = 200): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }
    this.refreshTimer = setTimeout(() => {
      this.refreshTimer = undefined;
      void this.refreshNow();
    }, delayMs);
  }

  syncCursor(editor: vscode.TextEditor | undefined): void {
    if (!this.view || !this.latestSnapshot || !editor || editor.document.languageId !== 'actus') {
      return;
    }
    const pos = editor.selection.active;
    const focusedBindingId = findBindingAtPosition(this.latestSnapshot, pos.line, pos.character);
    void this.view.webview.postMessage({ type: 'focus', focusedBindingId });
  }

  async refreshNow(): Promise<void> {
    if (!this.view) {
      return;
    }
    const editor = activeActusEditor();
    if (!editor) {
      this.activeDocumentUri = undefined;
      this.latestSnapshot = buildOwnershipGraph(undefined, undefined, undefined);
      void this.view.webview.postMessage({
        type: 'snapshot',
        snapshot: this.latestSnapshot,
        focusedBindingId: undefined,
      });
      return;
    }
    const document = editor.document;
    this.activeDocumentUri = document.uri;
    const fileName = path.basename(document.uri.fsPath || document.fileName);
    const client = this.getClient();
    let snapshot: OwnershipGraphSnapshot;

    if (!client || !client.isRunning()) {
      snapshot = buildOwnershipGraph(
        {
          schemaVersion: 1,
          state: 'unavailable',
          reason: 'Actus language server is not running',
        },
        undefined,
        fileName,
      );
    } else {
      const params = {
        textDocument: {
          uri: document.uri.toString(),
          version: document.version,
        },
      };
      try {
        const [memoryGraph, semanticModel] = await Promise.all([
          client.sendRequest<RawMemoryGraph>('actus/memoryGraph', params),
          client.sendRequest<RawSemanticModel>('actus/semanticModel', params).catch(() => undefined),
        ]);
        snapshot = buildOwnershipGraph(memoryGraph, semanticModel, fileName);
      } catch (err) {
        const detail = err instanceof Error ? err.message : 'request failed';
        snapshot = buildOwnershipGraph(
          {
            schemaVersion: 1,
            state: 'unavailable',
            reason: `Could not query actus/memoryGraph (${detail})`,
          },
          undefined,
          fileName,
        );
      }
    }

    this.latestSnapshot = snapshot;
    const pos = editor.selection.active;
    const focusedBindingId = findBindingAtPosition(this.latestSnapshot, pos.line, pos.character);
    void this.view.webview.postMessage({
      type: 'snapshot',
      snapshot: this.latestSnapshot,
      focusedBindingId,
    });
  }

  private async revealRange(range: LspRange): Promise<void> {
    if (!this.activeDocumentUri) {
      return;
    }
    const document = await vscode.workspace.openTextDocument(this.activeDocumentUri);
    const editor = await vscode.window.showTextDocument(document, { preserveFocus: false });
    const vsRange = new vscode.Range(
      new vscode.Position(range.start.line, range.start.character),
      new vscode.Position(range.end.line, Math.max(range.end.character, range.start.character + 1)),
    );
    editor.selection = new vscode.Selection(vsRange.start, vsRange.end);
    editor.revealRange(vsRange, vscode.TextEditorRevealType.InCenterIfOutsideViewport);
    editor.setDecorations(this.highlightDecoration, [vsRange]);
    setTimeout(() => editor.setDecorations(this.highlightDecoration, []), 1200);
  }

  dispose(): void {
    if (this.refreshTimer) {
      clearTimeout(this.refreshTimer);
    }
    this.highlightDecoration.dispose();
  }
}

function activeActusEditor(): vscode.TextEditor | undefined {
  const active = vscode.window.activeTextEditor;
  if (active && active.document.languageId === 'actus') {
    return active;
  }
  return vscode.window.visibleTextEditors.find(editor => editor.document.languageId === 'actus');
}

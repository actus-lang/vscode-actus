import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';

import { ActusCommandId, commandEntries } from './commandModel';
import { ActusWorkspaceKind } from './workspaceState';

interface CommandPanelMessage {
  type: 'run';
  id: ActusCommandId;
}

export class ActusCommandPanel implements vscode.WebviewViewProvider, vscode.Disposable {
  private view: vscode.WebviewView | undefined;
  private kind: ActusWorkspaceKind = 'none';
  private trusted = false;
  private sourceAvailable = false;

  constructor(private readonly run: (id: ActusCommandId) => Promise<void>) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = { enableScripts: true };
    view.webview.onDidReceiveMessage(message => this.handleMessage(message));
    this.render();
  }

  setState(kind: ActusWorkspaceKind, trusted: boolean, sourceAvailable: boolean): void {
    this.kind = kind;
    this.trusted = trusted;
    this.sourceAvailable = sourceAvailable;
    this.render();
  }

  dispose(): void {
    this.view = undefined;
  }

  private handleMessage(message: unknown): void {
    if (!isCommandMessage(message) || !this.isEnabled(message.id)) return;
    void this.run(message.id);
  }

  private isEnabled(id: ActusCommandId): boolean {
    if (!this.trusted) return false;
    if (id === 'new') return this.kind === 'empty';
    if (id === 'check' || id === 'build' || id === 'run') {
      return this.kind === 'project' && this.sourceAvailable;
    }
    return this.kind === 'project';
  }

  private render(): void {
    if (!this.view) return;
    const nonce = randomBytes(16).toString('hex');
    this.view.webview.html = renderHtml(commandEntries(), this.isEnabled.bind(this), this.kind, this.view.webview.cspSource, nonce);
  }
}

function isCommandMessage(message: unknown): message is CommandPanelMessage {
  if (!message || typeof message !== 'object') return false;
  const candidate = message as Partial<CommandPanelMessage>;
  return candidate.type === 'run' && commandEntries().some(entry => entry.id === candidate.id);
}

function renderHtml(
  entries: ReturnType<typeof commandEntries>,
  enabled: (id: ActusCommandId) => boolean,
  kind: ActusWorkspaceKind,
  cspSource: string,
  nonce: string,
): string {
  const buttons = entries.map(entry => `
    <button data-command="${entry.id}" ${enabled(entry.id) ? '' : 'disabled'}>
      <span>${entry.label}</span><small>${entry.description}</small>
    </button>`).join('');
  const state = kind === 'project' ? 'Actus project' : kind === 'empty' ? 'Empty directory' : 'No Actus project';
  return `<!doctype html><html><head><meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src 'nonce-${nonce}';"></head><body>
    <p class="state">${state}</p><section>${buttons}</section>
    <script nonce="${nonce}">
      const vscode = acquireVsCodeApi();
      document.querySelectorAll('button[data-command]').forEach(button => {
        button.addEventListener('click', () => vscode.postMessage({ type: 'run', id: button.dataset.command }));
      });
    </script>
    <style>
      body { padding: 8px 10px; font-family: var(--vscode-font-family); color: var(--vscode-foreground); }
      .state { margin: 0 0 10px; color: var(--vscode-descriptionForeground); font-size: 11px; }
      section { display: grid; gap: 6px; }
      button { display: flex; flex-direction: column; align-items: flex-start; gap: 2px; width: 100%; padding: 7px 9px; border: 1px solid var(--vscode-button-border, transparent); border-radius: 3px; background: var(--vscode-button-background); color: var(--vscode-button-foreground); cursor: pointer; text-align: left; }
      button:hover { background: var(--vscode-button-hoverBackground); }
      button:disabled { background: var(--vscode-disabledForeground); color: var(--vscode-editor-background); opacity: .55; cursor: default; }
      small { color: inherit; opacity: .8; }
    </style>
  </body></html>`;
}

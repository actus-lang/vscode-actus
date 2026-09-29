import * as vscode from 'vscode';
import { randomBytes } from 'node:crypto';

import { ActusCommandId, commandEntries } from './commandModel';
import { ActusWorkspaceKind } from './workspaceState';
import { renderCommandPanel } from '../ui/command-panel/commandPanelView';

interface CommandPanelMessage {
  type: 'run';
  id: ActusCommandId;
}

export class ActusCommandPanel implements vscode.WebviewViewProvider, vscode.Disposable {
  private view: vscode.WebviewView | undefined;
  private kind: ActusWorkspaceKind = 'none';
  private trusted = false;
  private sourceAvailable = false;
  private running: ActusCommandId | undefined;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly run: (id: ActusCommandId) => Promise<void>,
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.view = view;
    view.webview.options = {
      enableScripts: true,
      localResourceRoots: [vscode.Uri.joinPath(this.extensionUri, 'out', 'ui', 'command-panel')],
    };
    view.webview.onDidReceiveMessage(message => this.handleMessage(message));
    this.render();
  }

  setState(kind: ActusWorkspaceKind, trusted: boolean, sourceAvailable: boolean): void {
    this.kind = kind;
    this.trusted = trusted;
    this.sourceAvailable = sourceAvailable;
    this.render();
  }

  setBusy(command: ActusCommandId | undefined): void {
    this.running = command;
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
    if (this.running) return false;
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
    const stylesheetUri = this.view.webview.asWebviewUri(
      vscode.Uri.joinPath(this.extensionUri, 'out', 'ui', 'command-panel', 'commandPanel.css'),
    ).toString();
    this.view.webview.html = renderCommandPanel({
      entries: commandEntries(),
      enabled: this.isEnabled.bind(this),
      running: this.running,
      cspSource: this.view.webview.cspSource,
      nonce,
      stylesheetUri,
    });
  }
}

function isCommandMessage(message: unknown): message is CommandPanelMessage {
  if (!message || typeof message !== 'object') return false;
  const candidate = message as Partial<CommandPanelMessage>;
  return candidate.type === 'run' && commandEntries().some(entry => entry.id === candidate.id);
}

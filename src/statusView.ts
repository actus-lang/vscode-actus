import * as vscode from 'vscode';

import { LanguageServerSnapshot, statusEntries } from './statusModel';

class StatusTreeItem extends vscode.TreeItem {
  constructor(entry: { label: string; description: string }) {
    super(entry.label, vscode.TreeItemCollapsibleState.None);
    this.description = entry.description;
    this.contextValue = 'actus.status.entry';
  }
}

export class ActusStatusView implements vscode.TreeDataProvider<StatusTreeItem> {
  private readonly changed = new vscode.EventEmitter<void>();
  private snapshot: LanguageServerSnapshot = {
    state: 'unavailable',
    compilerPath: 'actus',
    target: 'host',
    detail: 'Language server has not started',
  };

  readonly onDidChangeTreeData = this.changed.event;

  setSnapshot(snapshot: LanguageServerSnapshot): void {
    this.snapshot = snapshot;
    this.changed.fire();
  }

  getTreeItem(item: StatusTreeItem): vscode.TreeItem {
    return item;
  }

  getChildren(): StatusTreeItem[] {
    return statusEntries(this.snapshot).map(entry => new StatusTreeItem(entry));
  }

  dispose(): void {
    this.changed.dispose();
  }
}

import * as vscode from 'vscode';

import { ActusCommandEntry, ActusCommandId, commandEntries, commandContributionId } from './commandModel';

class CommandTreeItem extends vscode.TreeItem {
  constructor(entry: ActusCommandEntry, enabled: boolean) {
    super(entry.label, vscode.TreeItemCollapsibleState.None);
    this.description = enabled ? entry.description : 'Unavailable in this workspace';
    this.contextValue = 'actus.command';
    if (enabled) {
      this.command = {
        command: commandContributionId(entry.id),
        title: entry.label,
      };
    }
  }
}

export class ActusCommandView implements vscode.TreeDataProvider<CommandTreeItem> {
  private readonly changed = new vscode.EventEmitter<void>();
  private enabled = new Set<ActusCommandId>();

  readonly onDidChangeTreeData = this.changed.event;

  getTreeItem(item: CommandTreeItem): vscode.TreeItem {
    return item;
  }

  getChildren(): CommandTreeItem[] {
    return commandEntries().map(entry => new CommandTreeItem(entry, this.enabled.has(entry.id)));
  }

  setEnabled(ids: ActusCommandId[]): void {
    this.enabled = new Set(ids);
    this.changed.fire();
  }

  dispose(): void {
    this.changed.dispose();
  }
}

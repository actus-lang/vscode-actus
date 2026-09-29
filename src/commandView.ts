import * as vscode from 'vscode';

import { ActusCommandEntry, commandEntries } from './commandModel';

class CommandTreeItem extends vscode.TreeItem {
  constructor(entry: ActusCommandEntry) {
    super(entry.label, vscode.TreeItemCollapsibleState.None);
    this.description = entry.description;
    this.contextValue = 'actus.command';
    this.command = {
      command: 'actus.executeCommand',
      title: entry.label,
      arguments: [entry.id],
    };
  }
}

export class ActusCommandView implements vscode.TreeDataProvider<CommandTreeItem> {
  readonly onDidChangeTreeData = undefined;

  getTreeItem(item: CommandTreeItem): vscode.TreeItem {
    return item;
  }

  getChildren(): CommandTreeItem[] {
    return commandEntries().map(entry => new CommandTreeItem(entry));
  }

  dispose(): void {}
}

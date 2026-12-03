import * as vscode from 'vscode';

import { readActusConfiguration } from '../extensionConfiguration';
import {
  COMMON_ACTUS_TARGETS,
  formatStatusBar,
  type StatusBarSnapshot,
} from './statusBarModel';

export interface StatusBarActions {
  onRestartServer: () => void;
  onShowOwnershipGraph: () => void;
  onCheckToolchain: () => void;
  onCopyMcpConfig: () => void;
}

export class ActusStatusBar implements vscode.Disposable {
  private readonly item: vscode.StatusBarItem;
  private snapshot: StatusBarSnapshot = {
    state: 'starting',
    profile: 'debug',
    target: 'host',
    detail: 'Starting language server',
  };

  constructor() {
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Left, 95);
    this.item.command = 'actus.openQuickMenu';
    this.update(this.snapshot);
    this.item.show();
  }

  update(snapshot: StatusBarSnapshot): void {
    this.snapshot = snapshot;
    const presentation = formatStatusBar(snapshot);
    this.item.text = presentation.text;
    this.item.tooltip = presentation.tooltip;
  }

  async openQuickMenu(actions: StatusBarActions): Promise<void> {
    const config = readActusConfiguration();
    const picks: Array<vscode.QuickPickItem & { id: string }> = [
      {
        id: 'profile',
        label: `$(settings-gear) Switch Build Profile`,
        description: `Current: ${config.profile}`,
      },
      {
        id: 'target',
        label: `$(circuit-board) Switch Target Triple`,
        description: `Current: ${config.target}`,
      },
      {
        id: 'ownership',
        label: '$(git-branch) Show Ownership Chain Graph',
        description: 'Open bottom panel for active .act file',
      },
      {
        id: 'toolchain',
        label: '$(cloud-download) Check / Update Actus Toolchain',
        description: this.snapshot.version ? `Installed: v${this.snapshot.version}` : undefined,
      },
      {
        id: 'mcp',
        label: '$(plug) Copy Actus MCP Server Config',
        description: 'JSON snippet for AI editors',
      },
      {
        id: 'restart',
        label: '$(refresh) Restart Actus Language Server',
      },
    ];

    const selected = await vscode.window.showQuickPick(picks, {
      title: 'Actus Quick Actions',
      placeHolder: 'Select an action or switch workspace profile/target',
    });
    if (!selected) {
      return;
    }

    const wsConfig = vscode.workspace.getConfiguration('actus', config.workspaceFolder?.uri);
    const targetScope = config.workspaceFolder
      ? vscode.ConfigurationTarget.Workspace
      : vscode.ConfigurationTarget.Global;

    if (selected.id === 'profile') {
      const next = await vscode.window.showQuickPick(['debug', 'release'], {
        title: 'Select Actus Build Profile',
        placeHolder: `Current: ${config.profile}`,
      });
      if (next && next !== config.profile) {
        await wsConfig.update('profile', next, targetScope);
      }
    } else if (selected.id === 'target') {
      const next = await vscode.window.showQuickPick([...COMMON_ACTUS_TARGETS, 'Custom target...'], {
        title: 'Select Actus Target Triple',
        placeHolder: `Current: ${config.target}`,
      });
      if (!next) return;
      let resolved = next;
      if (next === 'Custom target...') {
        const custom = await vscode.window.showInputBox({
          title: 'Custom Actus Target Triple',
          value: config.target,
          prompt: 'Enter a target triple (e.g. thumbv7em-none-eabihf)',
        });
        if (!custom?.trim()) return;
        resolved = custom.trim();
      }
      if (resolved !== config.target) {
        await wsConfig.update('target', resolved, targetScope);
      }
    } else if (selected.id === 'ownership') {
      actions.onShowOwnershipGraph();
    } else if (selected.id === 'toolchain') {
      actions.onCheckToolchain();
    } else if (selected.id === 'mcp') {
      actions.onCopyMcpConfig();
    } else if (selected.id === 'restart') {
      actions.onRestartServer();
    }
  }

  dispose(): void {
    this.item.dispose();
  }
}

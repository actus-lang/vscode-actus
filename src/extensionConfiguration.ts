import * as vscode from 'vscode';

export type AutoDownloadMode = 'auto' | 'prompt' | 'off';

export interface ActusToolchainConfiguration {
  autoDownload: AutoDownloadMode;
  version: string;
  addToTerminalPath: boolean;
}

export interface ActusExtensionConfiguration {
  compilerPath: string;
  target: string;
  profile: string;
  features: string[];
  toolchain: ActusToolchainConfiguration;
  workspaceFolder?: vscode.WorkspaceFolder;
}

export function readActusConfiguration(): ActusExtensionConfiguration {
  const workspaceFolder = activeWorkspaceFolder();
  const configuration = vscode.workspace.getConfiguration('actus', workspaceFolder?.uri);
  const rawAutoDownload = configuration.get<string>('toolchain.autoDownload', 'auto');
  const autoDownload: AutoDownloadMode =
    rawAutoDownload === 'prompt' || rawAutoDownload === 'off' ? rawAutoDownload : 'auto';
  return {
    compilerPath: configuration.get<string>('lsp.path', 'actus'),
    target: configuration.get<string>('target', 'host'),
    profile: configuration.get<string>('profile', 'debug'),
    features: configuration.get<string[]>('features', []),
    toolchain: {
      autoDownload,
      version: configuration.get<string>('toolchain.version', 'latest'),
      addToTerminalPath: configuration.get<boolean>('toolchain.addToTerminalPath', true),
    },
    workspaceFolder,
  };
}

function activeWorkspaceFolder(): vscode.WorkspaceFolder | undefined {
  const activeUri = vscode.window.activeTextEditor?.document.uri;
  if (activeUri) {
    const activeFolder = vscode.workspace.getWorkspaceFolder(activeUri);
    if (activeFolder) {
      return activeFolder;
    }
  }
  return vscode.workspace.workspaceFolders?.[0];
}

import * as vscode from 'vscode';

export interface ActusExtensionConfiguration {
  compilerPath: string;
  target: string;
  profile: string;
  features: string[];
  workspaceFolder?: vscode.WorkspaceFolder;
}

export function readActusConfiguration(): ActusExtensionConfiguration {
  const workspaceFolder = activeWorkspaceFolder();
  const configuration = vscode.workspace.getConfiguration('actus', workspaceFolder?.uri);
  return {
    compilerPath: configuration.get<string>('lsp.path', 'actus'),
    target: configuration.get<string>('target', 'host'),
    profile: configuration.get<string>('profile', 'debug'),
    features: configuration.get<string[]>('features', []),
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

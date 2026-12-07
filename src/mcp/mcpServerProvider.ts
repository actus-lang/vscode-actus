import * as vscode from 'vscode';

import { actusMcpServerEntries } from './mcpServerModel';

/** The id of the provider in `contributes.mcpServerDefinitionProviders`. */
export const ACTUS_MCP_PROVIDER_ID = 'actus.mcpServers';

/** The registered provider; `refresh` tells VS Code that the list changed. */
export interface ActusMcpServers extends vscode.Disposable {
  refresh(): void;
}

/**
 * Registers `actus mcp` with VS Code, one server per workspace folder, so that
 * an agent in VS Code can use the compiler without a hand-written `mcp.json`.
 * `resolveCommand` names the compiler the extension uses. Returns `undefined`
 * on a VS Code without the MCP provider API (before 1.101), where nothing is
 * registered.
 */
export function registerActusMcpServers(resolveCommand: () => string): ActusMcpServers | undefined {
  const register = (vscode.lm as Partial<typeof vscode.lm> | undefined)?.registerMcpServerDefinitionProvider;
  if (typeof register !== 'function' || typeof vscode.McpStdioServerDefinition !== 'function') {
    return undefined;
  }
  const changed = new vscode.EventEmitter<void>();
  const registration = register(ACTUS_MCP_PROVIDER_ID, {
    onDidChangeMcpServerDefinitions: changed.event,
    provideMcpServerDefinitions: () => {
      const folders = (vscode.workspace.workspaceFolders ?? []).map(folder => ({
        name: folder.name,
        fsPath: folder.uri.fsPath,
      }));
      return actusMcpServerEntries(folders, resolveCommand()).map(entry => {
        const definition = new vscode.McpStdioServerDefinition(entry.label, entry.command, [...entry.args]);
        definition.cwd = vscode.Uri.file(entry.cwd);
        return definition;
      });
    },
  });
  return {
    refresh: () => changed.fire(),
    dispose: () => {
      registration.dispose();
      changed.dispose();
    },
  };
}

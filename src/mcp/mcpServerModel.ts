/** A workspace folder as the MCP server list needs it. */
export interface McpWorkspaceFolder {
  readonly name: string;
  readonly fsPath: string;
}

/** One `actus mcp` server that the extension offers to VS Code. */
export interface ActusMcpServerEntry {
  readonly label: string;
  readonly command: string;
  readonly args: readonly string[];
  /** The folder the server is started in, which is its root. */
  readonly cwd: string;
}

/**
 * One `actus mcp` server for each workspace folder, started in that folder so
 * that the folder is the server's root. The working directory, not `--root`,
 * names the folder, so every compiler that has `actus mcp` serves it. With
 * one folder the label is `Actus`; with several, each label names its folder.
 */
export function actusMcpServerEntries(
  folders: readonly McpWorkspaceFolder[],
  command: string,
): ActusMcpServerEntry[] {
  return folders.map(folder => ({
    label: folders.length === 1 ? 'Actus' : `Actus (${folder.name})`,
    command,
    args: ['mcp'],
    cwd: folder.fsPath,
  }));
}

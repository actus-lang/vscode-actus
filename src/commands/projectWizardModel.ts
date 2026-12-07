export type ActusRuntimeKind = 'std' | 'core';

export function validateProjectName(name: string): string | undefined {
  const trimmed = name.trim();
  if (!trimmed) {
    return 'Project name cannot be empty';
  }
  if (!/^[a-zA-Z][a-zA-Z0-9_-]*$/.test(trimmed)) {
    return 'Use letters, digits, hyphens, or underscores, starting with a letter';
  }
  return undefined;
}

export function buildNewProjectArgs(name: string, runtime: ActusRuntimeKind): string[] {
  return ['new', name.trim(), '--runtime', runtime];
}

export function buildMcpConfigSnippet(compilerCommand: string): string {
  return JSON.stringify(
    {
      mcpServers: {
        actus: {
          command: compilerCommand,
          args: ['mcp', '--root', '${workspaceFolder}'],
        },
      },
    },
    null,
    2,
  );
}

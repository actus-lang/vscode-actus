import { readdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import * as path from 'node:path';

export type ActusWorkspaceKind = 'none' | 'empty' | 'project' | 'other';

export async function detectWorkspaceKind(workspaceRoot?: string): Promise<ActusWorkspaceKind> {
  if (!workspaceRoot) return 'none';
  try {
    const entries = await readdir(workspaceRoot, { withFileTypes: true });
    if (entries.some(entry => entry.isFile() && entry.name === 'Actus.toml')) return 'project';
    if (entries.length === 0) return 'empty';
    return 'other';
  } catch {
    return 'other';
  }
}

export function workspaceManifestPath(workspaceRoot: string): string {
  return path.join(workspaceRoot, 'Actus.toml');
}

export function hasDefaultEntry(workspaceRoot?: string): boolean {
  return workspaceRoot ? existsSync(path.join(workspaceRoot, 'src', 'main.act')) : false;
}

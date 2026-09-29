export type ActusCommandId =
  | 'new'
  | 'check'
  | 'build'
  | 'run'
  | 'test'
  | 'fmt'
  | 'watch'
  | 'lock';

export interface ActusCommandEntry {
  id: ActusCommandId;
  label: string;
  description: string;
}

export function commandContributionId(id: ActusCommandId): string {
  return `actus.${id}`;
}

const COMMANDS: ActusCommandEntry[] = [
  { id: 'new', label: 'Initialize Project', description: 'Initialize this folder as an Actus project' },
  { id: 'check', label: 'Check', description: 'Validate source' },
  { id: 'build', label: 'Build', description: 'Build an artifact' },
  { id: 'run', label: 'Run', description: 'Build and run a program' },
  { id: 'test', label: 'Test', description: 'Run project tests' },
  { id: 'fmt', label: 'Format', description: 'Format Actus sources' },
  { id: 'watch', label: 'Watch', description: 'Run one watch cycle' },
  { id: 'lock', label: 'Lock', description: 'Validate the lockfile' },
];

export function commandEntries(): ActusCommandEntry[] {
  return COMMANDS.map(entry => ({ ...entry }));
}

export function commandArguments(id: ActusCommandId, sourcePath?: string): string[] {
  if (id === 'new') {
    return ['init'];
  }
  if (id === 'check' || id === 'build' || id === 'run') {
    return sourcePath ? [id, sourcePath] : [id];
  }
  if (id === 'fmt') return sourcePath ? ['fmt', sourcePath, '--check'] : ['fmt', '--check'];
  if (id === 'watch') return ['watch', '--once'];
  if (id === 'lock') return ['lock', '--check'];
  return [id];
}

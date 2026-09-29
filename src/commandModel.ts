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
  { id: 'new', label: 'actus new', description: 'Create a project' },
  { id: 'check', label: 'actus check', description: 'Validate source' },
  { id: 'build', label: 'actus build', description: 'Build an artifact' },
  { id: 'run', label: 'actus run', description: 'Build and run a program' },
  { id: 'test', label: 'actus test', description: 'Run project tests' },
  { id: 'fmt', label: 'actus fmt', description: 'Format Actus sources' },
  { id: 'watch', label: 'actus watch', description: 'Run one watch cycle' },
  { id: 'lock', label: 'actus lock', description: 'Validate the lockfile' },
];

export function commandEntries(): ActusCommandEntry[] {
  return COMMANDS.map(entry => ({ ...entry }));
}

export function commandArguments(id: ActusCommandId, sourcePath?: string, projectName?: string): string[] {
  if (id === 'new') {
    return projectName ? ['new', projectName] : ['new'];
  }
  if (id === 'check' || id === 'build' || id === 'run') {
    return sourcePath ? [id, sourcePath] : [id];
  }
  if (id === 'fmt') return ['fmt', '--check'];
  if (id === 'watch') return ['watch', '--once'];
  if (id === 'lock') return ['lock', '--check'];
  return [id];
}

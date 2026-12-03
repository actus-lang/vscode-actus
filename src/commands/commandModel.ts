export type ActusCommandId =
  | 'new'
  | 'check'
  | 'build'
  | 'run'
  | 'test'
  | 'fix'
  | 'fmt'
  | 'fmt-check'
  | 'watch'
  | 'lock'
  | 'conformance'
  | 'publish'
  | 'version';

export interface ActusCommandEntry {
  id: ActusCommandId;
  label: string;
  description: string;
}

export function commandContributionId(id: ActusCommandId): string {
  return `actus.${id}`;
}

const COMMANDS: ActusCommandEntry[] = [
  { id: 'new', label: 'Init', description: 'Create project here' },
  { id: 'check', label: 'Check', description: 'Validate source' },
  { id: 'build', label: 'Build', description: 'Build an artifact' },
  { id: 'run', label: 'Run', description: 'Build and run a program' },
  { id: 'test', label: 'Test', description: 'Run project tests' },
  { id: 'fix', label: 'Fix', description: 'Apply safe diagnostic fixes' },
  { id: 'fmt', label: 'Format', description: 'Format Actus sources' },
  { id: 'fmt-check', label: 'Fmt Check', description: 'Check only; do not modify' },
  { id: 'watch', label: 'Watch', description: 'Run one watch cycle' },
  { id: 'lock', label: 'Lock', description: 'Validate the lockfile' },
  { id: 'conformance', label: 'Conformance', description: 'Check source structure limits' },
  { id: 'publish', label: 'Publish', description: 'Validate & package archive' },
  { id: 'version', label: 'Version', description: 'Print compiler & LLVM version' },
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
  if (id === 'fix') return sourcePath ? ['fix', sourcePath] : ['fix'];
  if (id === 'fmt') return sourcePath ? ['fmt', sourcePath] : ['fmt'];
  if (id === 'fmt-check') return sourcePath ? ['fmt', sourcePath, '--check'] : ['fmt', '--check'];
  if (id === 'watch') return ['watch', '--once'];
  if (id === 'lock') return ['lock', '--check'];
  if (id === 'conformance') return ['conformance'];
  if (id === 'publish') return ['publish'];
  if (id === 'version') return ['version'];
  return [id];
}

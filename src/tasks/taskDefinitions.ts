export const ACTUS_TASK_TYPE = 'actus';

export type ActusTaskCommand =
  | 'check'
  | 'build'
  | 'run'
  | 'test'
  | 'fix'
  | 'fmt'
  | 'conformance'
  | 'lock';

export interface ActusTaskDefinitionData {
  type: typeof ACTUS_TASK_TYPE;
  command: ActusTaskCommand;
  strict?: boolean;
  format?: 'human' | 'json';
  args?: string[];
}

export interface DefaultActusTaskSpec {
  label: string;
  definition: ActusTaskDefinitionData;
  group?: 'build' | 'test';
}

export const DEFAULT_ACTUS_TASKS: readonly DefaultActusTaskSpec[] = [
  { label: 'check', definition: { type: ACTUS_TASK_TYPE, command: 'check' }, group: 'build' },
  { label: 'build', definition: { type: ACTUS_TASK_TYPE, command: 'build' }, group: 'build' },
  { label: 'run', definition: { type: ACTUS_TASK_TYPE, command: 'run' } },
  { label: 'test', definition: { type: ACTUS_TASK_TYPE, command: 'test' }, group: 'test' },
  { label: 'fix', definition: { type: ACTUS_TASK_TYPE, command: 'fix' } },
  { label: 'fmt --check', definition: { type: ACTUS_TASK_TYPE, command: 'fmt', args: ['--check'] } },
  { label: 'conformance', definition: { type: ACTUS_TASK_TYPE, command: 'conformance' } },
  { label: 'lock --check', definition: { type: ACTUS_TASK_TYPE, command: 'lock', args: ['--check'] } },
];

function supportsProfileFlag(command: ActusTaskCommand): boolean {
  return command === 'build' || command === 'run' || command === 'test';
}

export function buildActusTaskArgs(definition: ActusTaskDefinitionData, profile?: string): string[] {
  const args: string[] = [definition.command];
  if (definition.strict) {
    args.push('--strict');
  }
  if (definition.format) {
    args.push('--format', definition.format);
  }
  const extraArgs = Array.isArray(definition.args)
    ? definition.args.filter((extra): extra is string => typeof extra === 'string' && Boolean(extra.trim()))
    : [];
  const hasExplicitProfile = extraArgs.some(arg => arg === '--release' || arg === '--profile');
  if (profile && supportsProfileFlag(definition.command) && !hasExplicitProfile) {
    args.push('--profile', profile);
  }
  args.push(...extraArgs);
  return args;
}

export function isSupportedActusTaskCommand(value: unknown): value is ActusTaskCommand {
  return value === 'check'
    || value === 'build'
    || value === 'run'
    || value === 'test'
    || value === 'fix'
    || value === 'fmt'
    || value === 'conformance'
    || value === 'lock';
}

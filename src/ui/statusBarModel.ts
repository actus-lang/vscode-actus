export type ActusServerState = 'starting' | 'ready' | 'unavailable';

export interface StatusBarSnapshot {
  state: ActusServerState;
  version?: string;
  profile: string;
  target: string;
  detail: string;
}

export interface StatusBarPresentation {
  text: string;
  tooltip: string;
}

export const COMMON_ACTUS_TARGETS: readonly string[] = [
  'host',
  'x86_64-unknown-linux-gnu',
  'aarch64-apple-darwin',
  'x86_64-pc-windows-msvc',
  'thumbv7em-none-eabihf',
];

export function formatStatusBar(snapshot: StatusBarSnapshot): StatusBarPresentation {
  const icon = snapshot.state === 'ready'
    ? '$(actus-logo)'
    : snapshot.state === 'starting'
      ? '$(sync~spin)'
      : '$(warning)';
  const versionPart = snapshot.version ? ` v${snapshot.version}` : '';
  const text = `${icon} Actus${versionPart} · ${snapshot.profile} · ${snapshot.target}`;
  const tooltip = [
    `Actus Language Server (${snapshot.state})`,
    snapshot.version ? `Compiler: v${snapshot.version}` : undefined,
    `Profile: ${snapshot.profile}`,
    `Target: ${snapshot.target}`,
    snapshot.detail,
    'Click for Actus quick actions',
  ].filter(Boolean).join('\n');
  return { text, tooltip };
}

export type LanguageServerState = 'starting' | 'ready' | 'unavailable';

export interface LanguageServerSnapshot {
  state: LanguageServerState;
  compilerPath: string;
  target: string;
  detail: string;
}

export interface StatusEntry {
  id: string;
  label: string;
  description: string;
}

export function statusEntries(snapshot: LanguageServerSnapshot): StatusEntry[] {
  return [
    { id: 'state', label: 'State', description: snapshot.state },
    { id: 'target', label: 'Target', description: snapshot.target },
    { id: 'compiler', label: 'Compiler', description: snapshot.compilerPath },
    { id: 'detail', label: 'Detail', description: snapshot.detail },
  ];
}

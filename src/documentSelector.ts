export interface ActusDocumentFilter {
  scheme: 'file' | 'untitled';
  language: 'actus';
}

export function actusDocumentSelector(): ActusDocumentFilter[] {
  return [
    { scheme: 'file', language: 'actus' },
    { scheme: 'untitled', language: 'actus' },
  ];
}

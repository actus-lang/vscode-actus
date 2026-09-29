export const ACTUS_LSP_PROTOCOL_VERSION = 1;
export const ACTUS_LSP_SCHEMA_VERSION = 1;

const ACTUS_CAPABILITIES = [
  'documentSync',
  'completion',
  'signatureHelp',
  'rename',
  'codeAction',
  'codeLens',
  'sourceWorkflow',
  'definition',
  'hover',
  'semanticTokens',
  'semanticModel',
  'formatting',
] as const;

export function initializationOptions(target: string): {
  target: string;
  actus: {
    protocolVersion: number;
    schemaVersion: number;
    capabilities: readonly string[];
  };
} {
  return {
    target,
    actus: {
      protocolVersion: ACTUS_LSP_PROTOCOL_VERSION,
      schemaVersion: ACTUS_LSP_SCHEMA_VERSION,
      capabilities: ACTUS_CAPABILITIES,
    },
  };
}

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
  'memoryGraph',
  'formatting',
] as const;

export function initializationOptions(target: string, profile = 'debug', features: readonly string[] = []): {
  target: string;
  profile: string;
  features: readonly string[];
  actus: {
    protocolVersion: number;
    schemaVersion: number;
    capabilities: readonly string[];
  };
} {
  return {
    target,
    profile,
    features,
    actus: {
      protocolVersion: ACTUS_LSP_PROTOCOL_VERSION,
      schemaVersion: ACTUS_LSP_SCHEMA_VERSION,
      capabilities: ACTUS_CAPABILITIES,
    },
  };
}

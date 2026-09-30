export const ACTUS_EXTENSION_ID = 'actus-lang.vscode-actus';
export const MINIMUM_ACTUS_VERSION = '0.1.0';
export const REQUIRED_LSP_PROTOCOL_VERSION = 1;
export const REQUIRED_LSP_SCHEMA_VERSION = 1;

interface InitializeResultContract {
  serverInfo?: { version?: string };
  actus?: {
    protocolVersion?: number;
    schemaVersion?: number;
  };
}

export function validateLanguageServerContract(result: unknown): string | undefined {
  const initializeResult = result as InitializeResultContract | undefined;
  const compilerVersion = initializeResult?.serverInfo?.version;
  if (!compilerVersion || !isSupportedVersion(compilerVersion, MINIMUM_ACTUS_VERSION)) {
    return `Actus compiler ${MINIMUM_ACTUS_VERSION} or newer is required`;
  }
  if (initializeResult?.actus?.protocolVersion !== REQUIRED_LSP_PROTOCOL_VERSION) {
    return `Actus LSP protocol ${REQUIRED_LSP_PROTOCOL_VERSION} is required`;
  }
  if (initializeResult?.actus?.schemaVersion !== REQUIRED_LSP_SCHEMA_VERSION) {
    return `Actus LSP schema ${REQUIRED_LSP_SCHEMA_VERSION} is required`;
  }
  return undefined;
}

function isSupportedVersion(actual: string, minimum: string): boolean {
  const actualParts = parseVersion(actual);
  const minimumParts = parseVersion(minimum);
  if (!actualParts || !minimumParts) {
    return false;
  }
  return actualParts.some((part, index) => part !== minimumParts[index])
    ? compareVersions(actualParts, minimumParts) >= 0
    : true;
}

function parseVersion(version: string): [number, number, number] | undefined {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version);
  if (!match) {
    return undefined;
  }
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

function compareVersions(left: [number, number, number], right: [number, number, number]): number {
  for (let index = 0; index < left.length; index += 1) {
    if (left[index] !== right[index]) {
      return left[index] > right[index] ? 1 : -1;
    }
  }
  return 0;
}

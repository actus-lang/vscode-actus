export interface DiscoveredMetaTest {
  name: string;
  line: number;
  character: number;
  endCharacter: number;
}

export interface ParsedTestResult {
  moduleName: string;
  testName: string;
  passed: boolean;
  durationMs?: number;
  detail: string;
}

export interface ActusTestRunArgsOptions {
  filePath?: string;
  testName?: string;
  exact?: boolean;
  profile?: string;
}

function maskActusLines(source: string): string[] {
  const rawLines = source.split(/\r?\n/);
  const masked: string[] = [];
  let inDocstring = false;

  for (const raw of rawLines) {
    let code = '';
    let i = 0;
    let inString = false;
    while (i < raw.length) {
      if (inDocstring) {
        if (raw.startsWith('"""', i)) {
          inDocstring = false;
          code += '   ';
          i += 3;
        } else {
          code += ' ';
          i += 1;
        }
        continue;
      }
      if (inString) {
        if (raw[i] === '\\' && i + 1 < raw.length) {
          code += '  ';
          i += 2;
          continue;
        }
        if (raw[i] === '"') {
          inString = false;
        }
        code += ' ';
        i += 1;
        continue;
      }
      if (raw.startsWith('"""', i)) {
        inDocstring = true;
        code += '   ';
        i += 3;
        continue;
      }
      if (raw[i] === '"') {
        inString = true;
        code += ' ';
        i += 1;
        continue;
      }
      if (raw[i] === '#' || raw.startsWith('//', i)) {
        code += ' '.repeat(raw.length - i);
        break;
      }
      code += raw[i];
      i += 1;
    }
    masked.push(code);
  }
  return masked;
}

export function discoverMetaTests(source: string): DiscoveredMetaTest[] {
  const lines = maskActusLines(source);
  const discovered: DiscoveredMetaTest[] = [];
  let pendingMetaTest = false;

  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const code = lines[lineIndex];
    const trimmed = code.trim();
    if (!trimmed) {
      continue;
    }

    if (/\bmeta\s+test\b/.test(trimmed)) {
      pendingMetaTest = true;
      const inlineVerb = /\bverb\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/.exec(code);
      if (inlineVerb) {
        discovered.push({
          name: inlineVerb[1],
          line: lineIndex,
          character: inlineVerb.index,
          endCharacter: inlineVerb.index + inlineVerb[0].length - 1,
        });
        pendingMetaTest = false;
      }
      continue;
    }

    if (pendingMetaTest) {
      const verbMatch = /\bverb\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*\(/.exec(code);
      if (verbMatch) {
        discovered.push({
          name: verbMatch[1],
          line: lineIndex,
          character: verbMatch.index,
          endCharacter: verbMatch.index + verbMatch[0].length - 1,
        });
        pendingMetaTest = false;
        continue;
      }
      if (/^(?:struct|enum|pack|role|perform|const|import|open|extern)\b/.test(trimmed)) {
        pendingMetaTest = false;
      }
    }
  }

  return discovered;
}

export function stripAnsi(text: string): string {
  return text.replace(/\x1b\[[0-9;]*m/g, '');
}

export function parseActusTestOutput(output: string): ParsedTestResult[] {
  const results: ParsedTestResult[] = [];
  for (const rawLine of stripAnsi(output).split(/\r?\n/)) {
    const line = rawLine.trim();
    const match = /^test\s+(.+)::([a-zA-Z_][a-zA-Z0-9_]*)\s+\.\.\.\s+(ok|FAILED)\s*(?:\(([^)]*)\))?(.*)$/.exec(line);
    if (!match) {
      continue;
    }
    const moduleName = match[1].trim();
    const testName = match[2].trim();
    const passed = match[3] === 'ok';
    const meta = (match[4] ?? '').trim();
    const trailing = (match[5] ?? '').trim();
    const msMatch = /(\d+)\s*ms\b/.exec(meta);
    const durationMs = msMatch ? Number(msMatch[1]) : undefined;
    const detail = [meta, trailing].filter(Boolean).join(' ').trim();
    results.push({
      moduleName,
      testName,
      passed,
      durationMs,
      detail,
    });
  }
  return results;
}

export function expectedModuleNameForFile(relFilePath: string): string | undefined {
  const normalized = relFilePath.replace(/\\/g, '/').replace(/^\.\//, '');
  if (!normalized) {
    return undefined;
  }
  const segments = normalized.split('/').filter(Boolean);
  if (segments.length === 0) {
    return undefined;
  }
  // Root integration tests live under `tests/*.act` -> module `tests`.
  if (segments[0] === 'tests') {
    return 'tests';
  }
  // Module tests live under `src/<module>/tests/*.act` -> module `<module>` (or `tests` for `src/tests/*.act`).
  const body = segments[0] === 'src' ? segments.slice(1) : segments;
  const testsIdx = body.lastIndexOf('tests');
  if (testsIdx > 0) {
    return body.slice(0, testsIdx).join('::');
  }
  if (testsIdx === 0) {
    return 'tests';
  }
  const stem = body[body.length - 1].replace(/\.act$/i, '');
  const prefix = body.slice(0, -1);
  if (prefix.length === 0) {
    return stem;
  }
  if (prefix[prefix.length - 1] === stem) {
    return prefix.join('::');
  }
  return [...prefix, stem].join('::');
}

export function matchTestResult(
  results: readonly ParsedTestResult[],
  relFilePath: string,
  testName: string,
): ParsedTestResult | undefined {
  const byVerb = results.filter(entry => entry.testName === testName);
  if (byVerb.length === 0) {
    return undefined;
  }
  const expectedModule = expectedModuleNameForFile(relFilePath);
  if (expectedModule) {
    const exactModule = byVerb.find(entry => entry.moduleName === expectedModule);
    if (exactModule) {
      return exactModule;
    }
    const suffixMatch = byVerb.find(entry => entry.moduleName.endsWith(`::${expectedModule}`));
    if (suffixMatch) {
      return suffixMatch;
    }
  }
  return byVerb.length === 1 ? byVerb[0] : undefined;
}

export function buildActusTestArgs(options: ActusTestRunArgsOptions): string[] {
  const args = ['test'];
  if (options.filePath) {
    args.push('--file', options.filePath);
  }
  if (options.testName) {
    args.push(options.testName);
    if (options.exact) {
      args.push('--exact');
    }
  }
  if (options.profile) {
    args.push('--profile', options.profile);
  }
  return args;
}

export function colorizeActusTestOutput(chunk: string): string {
  return chunk
    .replace(/\r?\n/g, '\r\n')
    .replace(/(test\s+.+?\s+\.\.\.\s+)(ok\b[^\r\n]*)/g, '$1\x1b[32m$2\x1b[0m')
    .replace(/(test\s+.+?\s+\.\.\.\s+)(FAILED\b[^\r\n]*)/g, '$1\x1b[31m$2\x1b[0m')
    .replace(/(test result:\s+)(ok\.)/g, '$1\x1b[32m$2\x1b[0m')
    .replace(/(test result:\s+)(FAILED\.)/g, '$1\x1b[31m$2\x1b[0m');
}

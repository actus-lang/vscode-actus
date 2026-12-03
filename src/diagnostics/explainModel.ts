export interface ExplainEntry {
  code: string;
  title?: string;
  markdown: string;
}

export function normalizeDiagnosticCode(input: string): string | undefined {
  const match = /\b(E\d{4})\b/i.exec(input.trim());
  return match ? match[1].toUpperCase() : undefined;
}

export function extractDiagnosticCode(
  code: string | number | { value: string | number } | undefined,
  message: string,
): string | undefined {
  if (typeof code === 'string') {
    const normalized = normalizeDiagnosticCode(code);
    if (normalized) {
      return normalized;
    }
  } else if (code && typeof code === 'object' && 'value' in code) {
    const normalized = normalizeDiagnosticCode(String(code.value));
    if (normalized) {
      return normalized;
    }
  }
  return normalizeDiagnosticCode(message);
}

export function parseExplainOutput(stdout: string, fallbackCode: string): ExplainEntry {
  const trimmed = stdout.trim();
  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        code?: unknown;
        title?: unknown;
        markdown?: unknown;
      };
      if (typeof parsed.markdown === 'string' && parsed.markdown.trim()) {
        return {
          code: typeof parsed.code === 'string' ? parsed.code : fallbackCode,
          title: typeof parsed.title === 'string' ? parsed.title : undefined,
          markdown: parsed.markdown,
        };
      }
    } catch {
      // Fall back to plain text below.
    }
  }
  return {
    code: fallbackCode,
    markdown: trimmed
      ? `# ${fallbackCode}\n\n${trimmed}\n`
      : `# ${fallbackCode}\n\nNo explanation was returned by \`actus explain ${fallbackCode}\`.\n`,
  };
}

export function renderExplainDocument(entry: ExplainEntry): string {
  const heading = entry.title
    ? `# ${entry.code}: ${entry.title}`
    : `# ${entry.code}`;
  if (entry.markdown.trimStart().startsWith('#')) {
    return entry.markdown;
  }
  return `${heading}\n\n${entry.markdown}`;
}

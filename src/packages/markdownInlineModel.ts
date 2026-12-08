/** Inline markdown of a README: code, bold, italic, links and text. No `vscode` import. */

export type InlineNode =
  | { t: 'text'; text: string }
  | { t: 'code'; text: string }
  | { t: 'strong'; children: InlineNode[] }
  | { t: 'em'; children: InlineNode[] }
  | { t: 'link'; url: string; children: InlineNode[] };

const MAX_DEPTH = 5;
const PUNCTUATION = /[\\`*_{}[\]()#+\-.!<>|~"'&]/;

function pushText(nodes: InlineNode[], text: string): void {
  if (!text) return;
  const last = nodes[nodes.length - 1];
  if (last && last.t === 'text') last.text += text;
  else nodes.push({ t: 'text', text });
}

function matchingBracket(text: string, open: number): number {
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === '\\') index += 1;
    else if (text[index] === '[') depth += 1;
    else if (text[index] === ']' && --depth === 0) return index;
  }
  return -1;
}

interface Bracketed {
  label: string;
  url: string;
  end: number;
}

/** `[label](url "title")` starting at `open` (the `[`); the title is dropped. */
function bracketed(text: string, open: number): Bracketed | undefined {
  const close = matchingBracket(text, open);
  if (close === -1 || text[close + 1] !== '(') return undefined;
  let end = -1;
  for (let index = close + 2, depth = 1; index < text.length; index += 1) {
    if (text[index] === '(') depth += 1;
    else if (text[index] === ')' && --depth === 0) {
      end = index;
      break;
    }
  }
  if (end === -1) return undefined;
  const url = text.slice(close + 2, end).trim().split(/\s+/)[0] ?? '';
  return { label: text.slice(open + 1, close), url: url.replace(/^<|>$/g, ''), end: end + 1 };
}

function closingRun(text: string, from: number, marker: string): number {
  for (let index = from; index < text.length; index += 1) {
    if (text[index] === '\\') index += 1;
    else if (text.startsWith(marker, index) && !/\s/.test(text[index - 1] ?? ' ')) {
      if (marker.length === 1 && text[index + 1] === marker) {
        index += 1;
        continue;
      }
      return index;
    }
  }
  return -1;
}

function emphasis(text: string, at: number, depth: number): { node: InlineNode; end: number } | undefined {
  const char = text[at];
  const double = text[at + 1] === char;
  const marker = double ? char + char : char;
  const start = at + marker.length;
  if (/\s/.test(text[start] ?? ' ')) return undefined;
  if (char === '_' && /[A-Za-z0-9]/.test(text[at - 1] ?? ' ')) return undefined;
  const close = closingRun(text, start, marker);
  if (close <= start) return undefined;
  if (char === '_' && /[A-Za-z0-9]/.test(text[close + marker.length] ?? ' ')) return undefined;
  const children = parseInline(text.slice(start, close), depth + 1);
  return { node: { t: double ? 'strong' : 'em', children }, end: close + marker.length };
}

function codeSpan(text: string, at: number): { node: InlineNode; end: number } | undefined {
  const run = /^`+/.exec(text.slice(at))![0];
  const close = text.indexOf(run, at + run.length);
  if (close === -1) return undefined;
  const inner = text.slice(at + run.length, close);
  const trimmed = inner.length > 2 && inner.startsWith(' ') && inner.endsWith(' ') ? inner.slice(1, -1) : inner;
  return { node: { t: 'code', text: trimmed }, end: close + run.length };
}

function linkNodes(text: string, at: number, depth: number): { nodes: InlineNode[]; end: number } | undefined {
  const image = text[at] === '!';
  const found = bracketed(text, image ? at + 1 : at);
  if (!found) return undefined;
  if (image) return { nodes: [{ t: 'text', text: found.label }], end: found.end };
  const children = parseInline(found.label, depth + 1);
  // Only an https link is kept as a link; any other target stays plain text.
  if (!/^https:\/\//i.test(found.url)) return { nodes: children, end: found.end };
  return { nodes: [{ t: 'link', url: found.url, children }], end: found.end };
}

/** Raw HTML is not interpreted: `<b>` stays the characters `<b>`. */
export function parseInline(text: string, depth = 0): InlineNode[] {
  const nodes: InlineNode[] = [];
  if (depth > MAX_DEPTH) return [{ t: 'text', text }];
  let index = 0;
  while (index < text.length) {
    const char = text[index];
    let consumed: { nodes: InlineNode[]; end: number } | undefined;
    if (char === '\\' && PUNCTUATION.test(text[index + 1] ?? '')) {
      pushText(nodes, text[index + 1]);
      index += 2;
      continue;
    }
    if (char === '`') {
      const span = codeSpan(text, index);
      if (span) consumed = { nodes: [span.node], end: span.end };
    } else if (char === '[' || (char === '!' && text[index + 1] === '[')) {
      consumed = linkNodes(text, index, depth);
    } else if (char === '*' || char === '_') {
      const em = emphasis(text, index, depth);
      if (em) consumed = { nodes: [em.node], end: em.end };
    }
    if (!consumed) {
      pushText(nodes, char === '`' ? text.slice(index, index + /^`+/.exec(text.slice(index))![0].length) : char);
      index += char === '`' ? /^`+/.exec(text.slice(index))![0].length : 1;
      continue;
    }
    for (const node of consumed.nodes) {
      if (node.t === 'text') pushText(nodes, node.text);
      else nodes.push(node);
    }
    index = consumed.end;
  }
  return nodes;
}

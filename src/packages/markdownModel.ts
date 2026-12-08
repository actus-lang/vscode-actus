/** Block markdown of a README as a small tree. No `vscode` import, no dependency. */

import { InlineNode, parseInline } from './markdownInlineModel';

export type { InlineNode } from './markdownInlineModel';

export interface ListItem {
  inline: InlineNode[];
  children: ListBlock[];
}

export interface ListBlock {
  t: 'list';
  ordered: boolean;
  items: ListItem[];
}

export type MarkdownBlock =
  | { t: 'heading'; level: number; inline: InlineNode[] }
  | { t: 'paragraph'; inline: InlineNode[] }
  | { t: 'code'; info: string; text: string }
  | ListBlock
  | { t: 'quote'; blocks: MarkdownBlock[] }
  | { t: 'rule' };

const FENCE = /^ {0,3}(`{3,}|~{3,})\s*([^\s`]*)/;
const HEADING = /^ {0,3}(#{1,6})(?:\s+(.*?))?\s*$/;
const RULE = /^ {0,3}([-*_])(?:\s*\1){2,}\s*$/;
const ITEM = /^( *)([-*+]|\d{1,9}[.)])\s+(.*)$/;
const MAX_QUOTE_DEPTH = 4;

function startsBlock(line: string): boolean {
  return FENCE.test(line) || HEADING.test(line) || RULE.test(line) || /^ {0,3}>/.test(line) || ITEM.test(line);
}

function parseFence(lines: string[], at: number): { block: MarkdownBlock; next: number } {
  const open = FENCE.exec(lines[at])!;
  const marker = open[1];
  const body: string[] = [];
  let index = at + 1;
  const closing = new RegExp(`^ {0,3}${marker[0] === '`' ? '`' : '~'}{${marker.length},}\\s*$`);
  while (index < lines.length && !closing.test(lines[index])) {
    body.push(lines[index]);
    index += 1;
  }
  // An unterminated fence runs to the end of the document.
  return { block: { t: 'code', info: open[2], text: body.join('\n') }, next: index + 1 };
}

function parseList(lines: string[], at: number, nested: boolean): { block: ListBlock; next: number } {
  const first = ITEM.exec(lines[at])!;
  const ordered = /\d/.test(first[2]);
  const baseIndent = first[1].length;
  const items: ListItem[] = [];
  let index = at;
  while (index < lines.length) {
    const match = ITEM.exec(lines[index]);
    if (!match || match[1].length !== baseIndent || /\d/.test(match[2]) !== ordered) break;
    const text = [match[3].trim()];
    const inner: string[] = [];
    index += 1;
    while (index < lines.length) {
      const line = lines[index];
      const indent = /^ */.exec(line)![0].length;
      const isItem = ITEM.exec(line);
      if (line.trim() === '' || indent <= baseIndent) break;
      if (isItem) inner.push(line);
      else if (inner.length > 0) inner.push(line);
      else text.push(line.trim());
      index += 1;
    }
    const children = nested ? [] : parseNestedLists(inner);
    const extra = nested ? inner.map(line => line.trim()) : [];
    items.push({ inline: parseInline([...text, ...extra].join(' ')), children });
    // A single blank line keeps the list going when the next line is another item of it.
    if (lines[index]?.trim() === '' && index + 1 < lines.length) {
      const following = ITEM.exec(lines[index + 1]);
      if (following && following[1].length === baseIndent && /\d/.test(following[2]) === ordered) index += 1;
    }
  }
  return { block: { t: 'list', ordered, items }, next: index };
}

function parseNestedLists(lines: string[]): ListBlock[] {
  const blocks: ListBlock[] = [];
  let index = 0;
  while (index < lines.length) {
    if (!ITEM.test(lines[index])) {
      index += 1;
      continue;
    }
    const parsed = parseList(lines, index, true);
    blocks.push(parsed.block);
    index = Math.max(parsed.next, index + 1);
  }
  return blocks;
}

function parseIndentedCode(lines: string[], at: number): { block: MarkdownBlock; next: number } {
  const body: string[] = [];
  let index = at;
  while (index < lines.length && (lines[index].trim() === '' || /^(?: {4}|\t)/.test(lines[index]))) {
    body.push(lines[index].replace(/^(?: {4}|\t)/, ''));
    index += 1;
  }
  while (body.length > 0 && body[body.length - 1].trim() === '') {
    body.pop();
    index -= 1;
  }
  return { block: { t: 'code', info: '', text: body.join('\n') }, next: index };
}

function parseQuote(lines: string[], at: number, depth: number): { block: MarkdownBlock; next: number } {
  const body: string[] = [];
  let index = at;
  while (index < lines.length && /^ {0,3}>/.test(lines[index])) {
    body.push(lines[index].replace(/^ {0,3}> ?/, ''));
    index += 1;
  }
  const blocks = depth >= MAX_QUOTE_DEPTH ? [{ t: 'paragraph' as const, inline: parseInline(body.join(' ')) }] : parseBlocks(body, depth + 1);
  return { block: { t: 'quote', blocks }, next: index };
}

function parseParagraph(lines: string[], at: number): { block: MarkdownBlock; next: number } {
  const text: string[] = [];
  let index = at;
  while (index < lines.length && lines[index].trim() !== '' && (index === at || !startsBlock(lines[index]))) {
    text.push(lines[index].trim());
    index += 1;
  }
  return { block: { t: 'paragraph', inline: parseInline(text.join(' ')) }, next: index };
}

function parseBlocks(lines: string[], depth: number): MarkdownBlock[] {
  const blocks: MarkdownBlock[] = [];
  let index = 0;
  while (index < lines.length) {
    const line = lines[index];
    let parsed: { block: MarkdownBlock; next: number } | undefined;
    const heading = HEADING.exec(line);
    if (line.trim() === '') {
      index += 1;
      continue;
    } else if (FENCE.test(line)) parsed = parseFence(lines, index);
    else if (heading) {
      const text = (heading[2] ?? '').replace(/\s+#+$/, '');
      parsed = { block: { t: 'heading', level: heading[1].length, inline: parseInline(text) }, next: index + 1 };
    } else if (RULE.test(line)) parsed = { block: { t: 'rule' }, next: index + 1 };
    else if (/^ {0,3}>/.test(line)) parsed = parseQuote(lines, index, depth);
    else if (ITEM.test(line) && /^ {0,3}\S/.test(line)) parsed = parseList(lines, index, false);
    else if (/^(?: {4}|\t)/.test(line)) parsed = parseIndentedCode(lines, index);
    else parsed = parseParagraph(lines, index);
    blocks.push(parsed.block);
    index = Math.max(parsed.next, index + 1);
  }
  return blocks;
}

/** The block tree of a markdown text. Raw HTML stays literal text and images become their alt text. */
export function parseMarkdown(text: string): MarkdownBlock[] {
  return parseBlocks(text.split(/\r?\n/), 0);
}

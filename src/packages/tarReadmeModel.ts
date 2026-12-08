/** Reads the README of a package archive (an uncompressed tar). No `vscode` import. */

const BLOCK = 512;
export const README_LIMIT_BYTES = 256 * 1024;

export interface ReadmeText {
  text: string;
  truncated: boolean;
}

function field(block: Buffer, start: number, length: number): string {
  const end = block.indexOf(0, start);
  const stop = end === -1 || end > start + length ? start + length : end;
  return block.toString('utf8', start, stop);
}

function entrySize(block: Buffer): number {
  if (block[124] & 0x80) {
    let size = 0;
    for (let index = 125; index < 136; index += 1) size = size * 256 + block[index];
    return size;
  }
  return parseInt(field(block, 124, 12).trim() || '0', 8);
}

function paxPath(data: Buffer): string | undefined {
  const text = data.toString('utf8');
  const match = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(text);
  return match ? match[1] : undefined;
}

function entryName(block: Buffer): string {
  const prefix = field(block, 345, 155);
  const name = field(block, 0, 100);
  return prefix ? `${prefix}/${name}` : name;
}

function isRootReadme(name: string): boolean {
  const bare = name.startsWith('./') ? name.slice(2) : name;
  return !bare.includes('/') && bare.startsWith('README');
}

/**
 * The first regular file at the package root whose name starts with README, as text,
 * cut at `limit` bytes. Files in a subdirectory are not taken. A tar cut short by a
 * download limit is read as far as it goes.
 */
export function extractReadme(archive: Buffer, limit: number = README_LIMIT_BYTES): ReadmeText | undefined {
  let offset = 0;
  let longName: string | undefined;
  while (offset + BLOCK <= archive.length) {
    const header = archive.subarray(offset, offset + BLOCK);
    if (header.every(byte => byte === 0)) return undefined;
    const size = entrySize(header);
    const type = String.fromCharCode(header[156] || 0x30);
    const start = offset + BLOCK;
    const data = archive.subarray(start, Math.min(start + size, archive.length));
    offset = start + Math.ceil(size / BLOCK) * BLOCK;
    if (type === 'L') {
      longName = data.toString('utf8').replace(/\0+$/, '');
      continue;
    }
    if (type === 'x') {
      longName = paxPath(data) ?? longName;
      continue;
    }
    const name = longName ?? entryName(header);
    longName = undefined;
    if (type === '0' && isRootReadme(name)) {
      const cut = data.subarray(0, limit);
      return { text: cut.toString('utf8'), truncated: size > limit || data.length < size };
    }
  }
  return undefined;
}

const assert = require('node:assert/strict');
const test = require('node:test');

const { extractReadme } = require('../../out/packages/tarReadmeModel.js');

function header(name, size, type = '0', prefix = '') {
  const block = Buffer.alloc(512);
  block.write(name, 0, 100, 'utf8');
  block.write('0000644\0', 100);
  block.write(size.toString(8).padStart(11, '0') + '\0', 124);
  block.write(type, 156);
  block.write('ustar\0', 257);
  if (prefix) block.write(prefix, 345, 155, 'utf8');
  return block;
}
function file(name, content, type = '0', prefix = '') {
  const data = Buffer.from(content);
  const padded = Buffer.alloc(Math.ceil(data.length / 512) * 512);
  data.copy(padded);
  return Buffer.concat([header(name, data.length, type, prefix), padded]);
}
const end = Buffer.alloc(1024);

test('takes the README at the package root', () => {
  const tar = Buffer.concat([file('Actus.toml', 'x'), file('README.md', '# Hello\n'), end]);
  assert.deepEqual(extractReadme(tar), { text: '# Hello\n', truncated: false });
});

test('takes the first root file whose name starts with README', () => {
  const tar = Buffer.concat([file('README.txt', 'first'), file('README.md', 'second'), end]);
  assert.equal(extractReadme(tar).text, 'first');
  assert.equal(extractReadme(Buffer.concat([file('./README', 'dot'), end])).text, 'dot');
});

test('returns undefined when there is no README', () => {
  assert.equal(extractReadme(Buffer.concat([file('Actus.toml', 'x'), file('src/lib.act', 'y'), end])), undefined);
  assert.equal(extractReadme(Buffer.alloc(0)), undefined);
  assert.equal(extractReadme(end), undefined);
});

test('a README in a subdirectory is not taken', () => {
  const tar = Buffer.concat([file('docs/README.md', 'nested'), file('src/README', 'nested2'), end]);
  assert.equal(extractReadme(tar), undefined);
  const named = Buffer.concat([file('README.d/notes.md', 'nested'), file('README/index', 'nested'), end]);
  assert.equal(extractReadme(named), undefined);
});

test('a directory entry or a name that only contains README is not taken', () => {
  const tar = Buffer.concat([file('README', '', '5'), file('NOT-README.md', 'x'), end]);
  assert.equal(extractReadme(tar), undefined);
});

test('content that is not a multiple of 512 bytes is read exactly, after padded entries', () => {
  const big = 'a'.repeat(1300);
  const tar = Buffer.concat([file('src/a.act', big), file('README.md', 'b'.repeat(513)), end]);
  assert.equal(extractReadme(tar).text, 'b'.repeat(513));
});

test('a GNU long name entry and a ustar prefix are understood', () => {
  const longDir = 'd'.repeat(120);
  const tar = Buffer.concat([
    file('././@LongLink', `${longDir}/README.md\0`, 'L'),
    file('truncated-name', 'nested long', '0'),
    file('README.md', 'root', '0'),
    end,
  ]);
  assert.equal(extractReadme(tar).text, 'root');
  const prefixed = Buffer.concat([file('README.md', 'in prefix dir', '0', 'pkg'), end]);
  assert.equal(extractReadme(prefixed), undefined);
});

test('a long name that is a root README is taken', () => {
  const tar = Buffer.concat([file('././@LongLink', 'README-' + 'x'.repeat(120) + '\0', 'L'), file('short', 'long-named', '0'), end]);
  assert.equal(extractReadme(tar).text, 'long-named');
});

test('a PAX path header names the next entry', () => {
  const record = ' path=src/README.md\n';
  const pax = `${String(record.length + 2).length + record.length}${record}`;
  const tar = Buffer.concat([file('PaxHeader', pax, 'x'), file('README.md', 'nested by pax'), file('README.txt', 'root'), end]);
  assert.equal(extractReadme(tar).text, 'root');
});

test('the README is cut at the limit and says so', () => {
  const tar = Buffer.concat([file('README.md', 'x'.repeat(2000)), end]);
  const cut = extractReadme(tar, 100);
  assert.equal(cut.text.length, 100);
  assert.equal(cut.truncated, true);
});

test('an archive cut short by a download limit still yields what it holds', () => {
  const tar = file('README.md', 'y'.repeat(1000));
  const partial = tar.subarray(0, 512 + 300);
  const read = extractReadme(partial);
  assert.equal(read.text.length, 300);
  assert.equal(read.truncated, true);
});

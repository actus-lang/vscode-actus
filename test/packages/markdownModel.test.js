const assert = require('node:assert/strict');
const test = require('node:test');

const { parseMarkdown } = require('../../out/packages/markdownModel.js');
const { parseInline } = require('../../out/packages/markdownInlineModel.js');

const text = value => ({ t: 'text', text: value });

test('headings of every level carry their level and inline content', () => {
  const blocks = parseMarkdown('# One\n## Two ##\n###### Six');
  assert.deepEqual(blocks.map(b => [b.t, b.level]), [['heading', 1], ['heading', 2], ['heading', 6]]);
  assert.deepEqual(blocks[1].inline, [text('Two')]);
  assert.equal(parseMarkdown('####### seven')[0].t, 'paragraph');
});

test('lines of one paragraph join; a blank line starts the next paragraph', () => {
  const blocks = parseMarkdown('first\nsecond\n\nthird');
  assert.deepEqual(blocks.map(b => b.t), ['paragraph', 'paragraph']);
  assert.deepEqual(blocks[0].inline, [text('first second')]);
});

test('a fenced code block keeps its text and info string', () => {
  const [block] = parseMarkdown('```toml\n[package]\n  name = "x"\n\n# not a heading\n```');
  assert.deepEqual(block, { t: 'code', info: 'toml', text: '[package]\n  name = "x"\n\n# not a heading' });
  assert.equal(parseMarkdown('~~~sh\nls\n~~~')[0].info, 'sh');
});

test('an unterminated fence runs to the end of the document', () => {
  const blocks = parseMarkdown('before\n\n```actus\nverb main():\n  x');
  assert.equal(blocks.length, 2);
  assert.deepEqual(blocks[1], { t: 'code', info: 'actus', text: 'verb main():\n  x' });
});

test('indented code is a code block without the indent', () => {
  const [block] = parseMarkdown('    one\n      two\n\n    three');
  assert.deepEqual(block, { t: 'code', info: '', text: 'one\n  two\n\nthree' });
});

test('unordered and ordered lists, with one nested level', () => {
  const [bullets] = parseMarkdown('- a\n- b\n  - b1\n  - b2\n- c');
  assert.equal(bullets.ordered, false);
  assert.equal(bullets.items.length, 3);
  assert.deepEqual(bullets.items[1].children[0].items.map(i => i.inline), [[text('b1')], [text('b2')]]);
  const [numbers] = parseMarkdown('1. x\n2. y');
  assert.equal(numbers.ordered, true);
  assert.equal(numbers.items.length, 2);
  assert.equal(parseMarkdown('* star\n+ plus')[0].t, 'list');
});

test('a list item continues on an indented line; a different marker kind starts a new list', () => {
  const blocks = parseMarkdown('- long\n  item\n1. other');
  assert.deepEqual(blocks[0].items[0].inline, [text('long item')]);
  assert.equal(blocks[1].ordered, true);
});

test('block quotes hold blocks', () => {
  const [quote] = parseMarkdown('> # Title\n> text');
  assert.equal(quote.t, 'quote');
  assert.deepEqual(quote.blocks.map(b => b.t), ['heading', 'paragraph']);
});

test('horizontal rules', () => {
  assert.deepEqual(parseMarkdown('---\n***\n___\n- - -').map(b => b.t), ['rule', 'rule', 'rule', 'rule']);
});

test('inline code, bold and italic', () => {
  assert.deepEqual(parseInline('a `b *c*` **d** *e* _f_'), [
    text('a '), { t: 'code', text: 'b *c*' }, text(' '),
    { t: 'strong', children: [text('d')] }, text(' '),
    { t: 'em', children: [text('e')] }, text(' '),
    { t: 'em', children: [text('f')] },
  ]);
});

test('underscores inside words and unmatched markers stay text', () => {
  assert.deepEqual(parseInline('snake_case_name and 2 * 3'), [text('snake_case_name and 2 * 3')]);
  assert.deepEqual(parseInline('**open and `tick'), [text('**open and `tick')]);
});

test('raw HTML stays literal text', () => {
  const [block] = parseMarkdown('<script>alert(1)</script> and <b>bold</b>\n\n<img src="https://x/y.png">');
  assert.deepEqual(block.inline, [text('<script>alert(1)</script> and <b>bold</b>')]);
  assert.deepEqual(parseMarkdown('<img src="https://x/y.png">')[0].inline, [text('<img src="https://x/y.png">')]);
});

test('an image becomes its alt text and never a node that loads', () => {
  assert.deepEqual(parseInline('![logo](https://x/logo.png) end'), [text('logo end')]);
  assert.deepEqual(parseInline('[![badge](https://x/b.svg)](https://x/page)')[0].children, [text('badge')]);
});

test('an https link is a link; other targets keep only their text', () => {
  assert.deepEqual(parseInline('[site](https://example.org/a "title")'), [
    { t: 'link', url: 'https://example.org/a', children: [text('site')] },
  ]);
  assert.deepEqual(parseInline('[a](http://x) [b](javascript:alert(1)) [c](docs/guide.md) [d](#top) [e](mailto:a@b)'),
    [text('a b c d e')]);
});

test('link text may hold inline markup', () => {
  const [link] = parseInline('[`code` here](https://example.org)');
  assert.equal(link.t, 'link');
  assert.deepEqual(link.children, [{ t: 'code', text: 'code' }, text(' here')]);
});

test('a backslash escapes a marker', () => {
  assert.deepEqual(parseInline('\\*not\\* \\[x\\]'), [text('*not* [x]')]);
});

test('deeply nested markup and empty input do not fail', () => {
  assert.deepEqual(parseMarkdown(''), []);
  assert.doesNotThrow(() => parseMarkdown('> '.repeat(50) + 'x'));
  assert.doesNotThrow(() => parseInline('*'.repeat(200) + 'a' + '*'.repeat(200)));
});

test('an underscore that starts inside a word does not open italics', () => {
  assert.deepEqual(parseInline('a_b_'), [text('a_b_')]);
});

test('inline nesting is limited in depth', () => {
  let wrapped = 'x';
  for (let level = 0; level < 12; level += 1) wrapped = `[${wrapped}](https://example.org/${level})`;
  const depthOf = nodes => 1 + Math.max(0, ...nodes.map(n => (n.children ? depthOf(n.children) : 0)));
  const depth = depthOf(parseInline(wrapped));
  assert.ok(depth > 2 && depth <= 8, `depth ${depth}`);
});

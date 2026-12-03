const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..', '..');
const grammar = JSON.parse(fs.readFileSync(path.join(root, 'syntaxes', 'actus.tmLanguage.json'), 'utf8'));
const langConfig = JSON.parse(fs.readFileSync(path.join(root, 'language-configuration.json'), 'utf8'));
const snippets = JSON.parse(fs.readFileSync(path.join(root, 'snippets', 'actus.json'), 'utf8'));

function compilePatterns(repoEntry) {
  return repoEntry.patterns.map(rule => ({
    name: rule.name,
    regex: new RegExp(rule.match),
  }));
}

test('highlights Actus # comments and modern control/storage/ownership keywords', () => {
  const commentRules = compilePatterns(grammar.repository.comments);
  assert.equal(commentRules.some(r => r.name === 'comment.line.number-sign.actus' && r.regex.test('# Actus comment')), true);

  const keywordRules = compilePatterns(grammar.repository.keywords);
  for (const kw of ['else', 'for', 'repeat', 'in', 'const', 'ref', 'serialize', 'erg', 'abs', 'dat', 'ins']) {
    assert.equal(
      keywordRules.some(r => r.regex.test(kw)),
      true,
      `expected keyword "${kw}" to match a grammar rule`,
    );
  }
});

test('highlights booleans, intrinsics, numeric suffixes, floats, and wrapping/saturating operators', () => {
  const boolRules = compilePatterns(grammar.repository.booleans);
  assert.equal(boolRules.some(r => r.regex.test('true')), true);
  assert.equal(boolRules.some(r => r.regex.test('false')), true);

  const intrinsicRules = compilePatterns(grammar.repository.intrinsics);
  for (const fn of ['copy(', 'append(', 'print(', 'println(']) {
    assert.equal(intrinsicRules.some(r => r.regex.test(fn)), true, `expected intrinsic "${fn}"`);
  }

  const numberRules = compilePatterns(grammar.repository.numbers);
  for (const num of ['42u32', '3.14f64', '0xFF_u8', '0b1010_u4']) {
    assert.equal(numberRules.some(r => r.regex.test(num)), true, `expected number "${num}"`);
  }

  const opRules = compilePatterns(grammar.repository.operators);
  for (const op of ['::', '..', '?', '+%', '-|', '*%=', '=>', '->']) {
    assert.equal(opRules.some(r => r.regex.test(op)), true, `expected operator "${op}"`);
  }
});

test('language configuration uses # line comments and defines indentation and folding', () => {
  assert.equal(langConfig.comments.lineComment, '#');
  assert.ok(langConfig.indentationRules.increaseIndentPattern);
  assert.ok(langConfig.folding.markers.start);
});

test('snippets cover core Actus constructs with valid prefixes and bodies', () => {
  const prefixes = new Set(Object.values(snippets).map(entry => entry.prefix));
  for (const expected of ['verb', 'test', 'struct', 'enum', 'pack', 'case', 'caseres', 'caseopt', 'doc']) {
    assert.equal(prefixes.has(expected), true, `missing snippet prefix "${expected}"`);
  }
});

test('package.json contributes distinct colors and semantic token types for erg, abs, ins, dat', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const tokenIds = new Set(pkg.contributes.semanticTokenTypes.map(entry => entry.id));
  for (const id of ['ownership-erg', 'ownership-abs', 'ownership-ins', 'ownership-dat']) {
    assert.equal(tokenIds.has(id), true, `missing semanticTokenType "${id}"`);
  }
  const tmRules = pkg.contributes.configurationDefaults['editor.tokenColorCustomizations'].textMateRules;
  const colors = new Set(tmRules.map(rule => rule.settings.foreground));
  assert.equal(tmRules.length, 4);
  assert.equal(colors.size, 4, 'each ownership role must have a distinct foreground color');
});

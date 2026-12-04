const assert = require('node:assert/strict');
const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const root = path.resolve(__dirname, '..', '..');
const snippets = JSON.parse(fs.readFileSync(path.join(root, 'snippets', 'actus.json'), 'utf8'));

function expandSnippetBody(lines) {
  const values = new Map();
  let text = lines.join('\n');
  // Replace choice placeholders ${1|a,b|} with first choice.
  text = text.replace(/\$\{(\d+)\|([^,|}]*)[^|}]*\|\}/g, (_, idx, first) => {
    values.set(idx, first);
    return first;
  });
  // Replace default placeholders ${1:default} (repeat to handle simple nesting).
  for (let pass = 0; pass < 3; pass += 1) {
    text = text.replace(/\$\{(\d+):([^{}]*)\}/g, (_, idx, def) => {
      const resolved = def.replace(/\$(\d+)/g, (__, ref) => values.get(ref) ?? '');
      values.set(idx, resolved);
      return resolved;
    });
  }
  // Replace remaining back-references ($1, $2, ...) and final cursor $0.
  text = text.replace(/\$(\d+)/g, (_, ref) => (ref === '0' ? '' : (values.get(ref) ?? '')));
  return text;
}

function wrapSnippetForCheck(prefix, expanded) {
  switch (prefix) {
    case 'verb':
    case 'test':
    case 'struct':
    case 'enum':
    case 'pack':
      return `${expanded}\n\nverb main() -> Int {\n  return 0;\n}\n`;
    case 'doc':
      return `${expanded}\nverb main() -> Int {\n  return 0;\n}\n`;
    case 'case':
      return [
        'enum Sample { Pattern, Other }',
        'verb main() -> Int {',
        '  erg value: Sample = Sample.Pattern;',
        '  erg result: Int = 1;',
        '  erg fallback: Int = 0;',
        `  erg out: Int = ${expanded};`,
        '  return out;',
        '}',
        '',
      ].join('\n');
    case 'caseres':
      return [
        'enum SampleErr { Failed }',
        'verb main() -> Int {',
        '  erg result: Result[Int, SampleErr] = Result[Int, SampleErr].Ok(1);',
        '  erg fallback: Int = 0;',
        `  erg out: Int = ${expanded};`,
        '  return out;',
        '}',
        '',
      ].join('\n');
    case 'caseopt':
      return [
        'verb main() -> Int {',
        '  erg option: Option[Int] = Option[Int].Some(1);',
        '  erg fallback: Int = 0;',
        `  erg out: Int = ${expanded};`,
        '  return out;',
        '}',
        '',
      ].join('\n');
    default:
      return `${expanded}\n`;
  }
}

function findActusOnPath() {
  const check = spawnSync('actus', ['--version'], { encoding: 'utf8' });
  return check.status === 0;
}

test('every snippet expands into valid Actus code accepted by actus check', t => {
  if (!findActusOnPath()) {
    t.skip('NOT RUN: actus binary not found on PATH');
    return;
  }

  const tempDir = fs.mkdtempSync(path.join(os.tmpdir(), 'actus-snippets-'));
  try {
    for (const [title, entry] of Object.entries(snippets)) {
      const expanded = expandSnippetBody(entry.body);
      const source = wrapSnippetForCheck(entry.prefix, expanded);
      const filePath = path.join(tempDir, `${entry.prefix}.act`);
      fs.writeFileSync(filePath, source, 'utf8');

      const result = spawnSync('actus', ['check', filePath], {
        cwd: tempDir,
        encoding: 'utf8',
      });
      assert.equal(
        result.status,
        0,
        `Snippet "${title}" (${entry.prefix}) failed actus check:\n${result.stdout}${result.stderr}\n--- source ---\n${source}`,
      );
    }
  } finally {
    fs.rmSync(tempDir, { recursive: true, force: true });
  }
});

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const { commandArguments, commandEntries, isActusCommandId } = require('../../out/commands/commandModel.js');

test('command registry exposes the supported Actus CLI surface', () => {
  assert.deepEqual(commandEntries().map(entry => entry.id), [
    'new', 'check', 'build', 'run', 'test', 'fix', 'fmt', 'fmt-check', 'watch', 'lock',
    'conformance', 'publish', 'version',
  ]);
});

test('command arguments preserve the selected source and deterministic flags', () => {
  assert.deepEqual(commandArguments('new'), ['init']);
  assert.deepEqual(commandArguments('check', '/workspace/main.act'), ['check', '/workspace/main.act']);
  assert.deepEqual(commandArguments('fix', '/workspace/main.act'), ['fix', '/workspace/main.act']);
  assert.deepEqual(commandArguments('fix'), ['fix']);
  assert.deepEqual(commandArguments('fmt', '/workspace/main.act'), ['fmt', '/workspace/main.act']);
  assert.deepEqual(commandArguments('fmt-check', '/workspace/main.act'), ['fmt', '/workspace/main.act', '--check']);
  assert.deepEqual(commandArguments('watch'), ['watch', '--once']);
  assert.deepEqual(commandArguments('lock'), ['lock', '--check']);
  assert.deepEqual(commandArguments('conformance'), ['conformance']);
  assert.deepEqual(commandArguments('publish'), ['publish']);
  assert.deepEqual(commandArguments('version'), ['version']);
  assert.deepEqual(commandArguments('build', '/workspace/main.act', 'release'), ['build', '/workspace/main.act', '--profile', 'release']);
  assert.deepEqual(commandArguments('run', '/workspace/main.act', 'release'), ['run', '/workspace/main.act', '--profile', 'release']);
  assert.deepEqual(commandArguments('test', undefined, 'release'), ['test', '--profile', 'release']);
  assert.deepEqual(commandArguments('check', '/workspace/main.act', 'release'), ['check', '/workspace/main.act']);
});

test('actus.executeCommand is hidden from the command palette and rejects invalid ids', () => {
  assert.equal(isActusCommandId('build'), true);
  assert.equal(isActusCommandId(undefined), false);
  assert.equal(isActusCommandId(''), false);
  assert.equal(isActusCommandId('not-a-command'), false);

  const pkgPath = path.resolve(__dirname, '..', '..', 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const paletteEntries = pkg.contributes?.menus?.commandPalette ?? [];
  assert.equal(
    paletteEntries.some(entry => entry.command === 'actus.executeCommand' && entry.when === 'false'),
    true,
    'expected actus.executeCommand to be hidden from the command palette',
  );
});

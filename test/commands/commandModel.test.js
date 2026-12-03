const assert = require('node:assert/strict');
const test = require('node:test');

const { commandArguments, commandEntries } = require('../../out/commands/commandModel.js');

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
});

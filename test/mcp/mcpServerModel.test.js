const assert = require('node:assert/strict');
const test = require('node:test');

const { actusMcpServerEntries } = require('../../out/mcp/mcpServerModel.js');

const COMPILER = '/home/user/.actus/current/bin/actus';

test('offers one actus mcp server started in the only workspace folder', () => {
  assert.deepEqual(actusMcpServerEntries([{ name: 'shapes', fsPath: '/work/shapes' }], COMPILER), [
    { label: 'Actus', command: COMPILER, args: ['mcp'], cwd: '/work/shapes' },
  ]);
});

test('offers one server per workspace folder, each label naming its folder', () => {
  const entries = actusMcpServerEntries(
    [
      { name: 'app', fsPath: '/work/app' },
      { name: 'wire', fsPath: '/work/wire' },
    ],
    COMPILER,
  );
  assert.deepEqual(entries.map(entry => [entry.label, entry.cwd]), [
    ['Actus (app)', '/work/app'],
    ['Actus (wire)', '/work/wire'],
  ]);
});

test('offers no server without a workspace folder', () => {
  assert.deepEqual(actusMcpServerEntries([], COMPILER), []);
});

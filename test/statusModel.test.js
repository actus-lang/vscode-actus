const assert = require('node:assert/strict');
const test = require('node:test');

const { statusEntries } = require('../out/statusModel.js');

test('status entries expose compiler-backed state without editable actions', () => {
  assert.deepEqual(statusEntries({
    state: 'ready',
    compilerPath: '/home/user/.cargo/bin/actus',
    target: 'x86_64-unknown-linux-gnu',
    detail: 'Compiler-backed features are available',
  }), [
    { id: 'state', label: 'State', description: 'ready' },
    { id: 'target', label: 'Target', description: 'x86_64-unknown-linux-gnu' },
    { id: 'compiler', label: 'Compiler', description: '/home/user/.cargo/bin/actus' },
    { id: 'detail', label: 'Detail', description: 'Compiler-backed features are available' },
  ]);
});

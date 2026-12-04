const assert = require('node:assert/strict');
const test = require('node:test');

const {
  buildOwnershipGraph,
  filterOwnershipRows,
  findBindingAtPosition,
} = require('../../out/ownership/ownershipGraphModel.js');

const SAMPLE_MEMORY_GRAPH = {
  state: 'available',
  nodes: [
    {
      id: 'binding:0',
      kind: 'binding',
      name: 'log',
      role: 'erg',
      state: 'Moved',
      range: { start: { line: 9, character: 4 }, end: { line: 9, character: 26 } },
    },
    {
      id: 'borrow:0',
      kind: 'view',
      state: 'Frozen',
      range: { start: { line: 10, character: 12 }, end: { line: 10, character: 20 } },
    },
    {
      id: 'loan:0',
      kind: 'loan',
      state: 'Suspended',
      callee: 'record',
      parameter: 'log',
      range: { start: { line: 11, character: 4 }, end: { line: 11, character: 36 } },
    },
    {
      id: 'cleanup:0',
      kind: 'cleanup',
      state: 'Planned',
      range: { start: { line: 14, character: 0 }, end: { line: 14, character: 1 } },
      actions: [
        { kind: 'endBorrow', borrowId: 0 },
        { kind: 'dropBinding', bindingIndex: 0 },
      ],
    },
  ],
  edges: [
    { kind: 'viewOrigin', from: 'binding:0', to: 'borrow:0' },
    { kind: 'loan', from: 'binding:0', to: 'loan:0' },
  ],
};

const SAMPLE_SEMANTIC_MODEL = {
  state: 'available',
  bindings: [{ index: 0, name: 'log', role: 'erg', type: 'Buffer', ownership: 'Moved' }],
  argumentRoles: [
    {
      callee: 'archive',
      parameter: 'log',
      role: 'dat',
      source: 'explicit',
      argumentRange: { start: { line: 12, character: 17 }, end: { line: 12, character: 24 } },
    },
  ],
};

test('builds ordered ownership chain events across erg, abs, ins, dat, and drop', () => {
  const snapshot = buildOwnershipGraph(SAMPLE_MEMORY_GRAPH, SAMPLE_SEMANTIC_MODEL, 'main.act');
  assert.equal(snapshot.state, 'available');
  assert.equal(snapshot.fileName, 'main.act');
  assert.equal(snapshot.bindings.length, 1);
  assert.equal(snapshot.bindings[0].typeName, 'Buffer');

  const roles = snapshot.rows.map(row => row.role);
  assert.deepEqual(roles, ['erg', 'abs', 'ins', 'dat', 'abs', 'drop']);
  assert.equal(snapshot.rows[2].summary, 'ins log -> record(log:)');
  assert.equal(snapshot.rows[3].summary, 'dat log -> archive(log:)');
  assert.equal(snapshot.rows[5].summary, 'drop log');
});

test('finds the focused binding at a cursor position and filters rows cleanly', () => {
  const snapshot = buildOwnershipGraph(SAMPLE_MEMORY_GRAPH, SAMPLE_SEMANTIC_MODEL, 'main.act');
  assert.equal(findBindingAtPosition(snapshot, 11, 10), 'binding:0');
  assert.equal(findBindingAtPosition(snapshot, 50, 0), undefined);

  const loansOnly = filterOwnershipRows(snapshot.rows, { role: 'ins' });
  assert.equal(loansOnly.length, 1);
  assert.equal(loansOnly[0].role, 'ins');

  const bySearch = filterOwnershipRows(snapshot.rows, { search: 'archive' });
  assert.equal(bySearch.length, 1);
  assert.equal(bySearch[0].role, 'dat');
});

test('returns unavailable snapshot gracefully when memoryGraph is missing or invalid', () => {
  const unavailable = buildOwnershipGraph(undefined, undefined, 'broken.act');
  assert.equal(unavailable.state, 'unavailable');
  assert.equal(unavailable.rows.length, 0);

  const invalid = buildOwnershipGraph({ state: 'invalid', reason: 'parse error' }, undefined, 'broken.act');
  assert.equal(invalid.state, 'invalid');
  assert.match(invalid.reason || '', /parse error/);
  assert.match(invalid.reason || '', /file that checks/i);
});

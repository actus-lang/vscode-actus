const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const {
  buildOwnershipGraph,
} = require('../../out/ownership/ownershipGraphModel.js');

function loadFixture(name) {
  const filePath = path.join(__dirname, 'fixtures', name);
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

test('recorded scalar_and_roles fixture: scalar binding gets Value state and no cleanup row', () => {
  const fixture = loadFixture('scalar_and_roles.json');
  const snapshot = buildOwnershipGraph(fixture.memoryGraph, fixture.semanticModel, 'scalar_and_roles.act');

  assert.equal(snapshot.state, 'available');
  const countRows = snapshot.rows.filter(r => r.bindingName === 'count');
  assert.equal(countRows.length, 1);
  assert.equal(countRows[0].kind, 'value');
  assert.equal(countRows[0].state, 'Value');
  assert.equal(countRows[0].line, 16);
  assert.equal(snapshot.rows.some(r => r.kind === 'cleanup' && r.bindingName === 'count'), false);
});

test('recorded struct_lifo fixture: Buffer and struct get exact compiler cleanup actions in LIFO order at scope exit', () => {
  const fixture = loadFixture('struct_lifo.json');
  const snapshot = buildOwnershipGraph(fixture.memoryGraph, fixture.semanticModel, 'struct_lifo.act');

  assert.equal(snapshot.state, 'available');
  const cleanupRows = snapshot.rows.filter(r => r.kind === 'cleanup');
  assert.deepEqual(
    cleanupRows.map(r => r.summary),
    ['drop packet', 'drop first'],
  );
  // Scope exit is line 10 (0-based) => Ln 11 (1-based), after bindings on lines 7..9.
  assert.equal(cleanupRows[0].line, 11);
  assert.equal(cleanupRows[1].line, 11);
  assert.equal(snapshot.rows.some(r => r.bindingName === 'request_id' && r.kind === 'cleanup'), false);
  // Empty struct declaration should not appear as a verb header.
  assert.equal(snapshot.rows.some(r => r.kind === 'verb' && r.bindingName === 'Packet'), false);
});

test('recorded scalar_and_roles fixture: abs view resolves quoted owner, shows Frozen and scope-end release', () => {
  const fixture = loadFixture('scalar_and_roles.json');
  const snapshot = buildOwnershipGraph(fixture.memoryGraph, fixture.semanticModel, 'scalar_and_roles.act');

  const viewRow = snapshot.rows.find(r => r.kind === 'view' && r.bindingName === 'buf');
  assert.ok(viewRow, 'expected abs view row for buf');
  assert.equal(viewRow.bindingId, 'binding:4');
  assert.equal(viewRow.role, 'abs');
  assert.equal(viewRow.state, 'Frozen');
  assert.equal(viewRow.line, 19);

  const releaseRow = snapshot.rows.find(r => r.kind === 'cleanup' && r.role === 'abs' && r.bindingId === 'binding:4');
  assert.ok(releaseRow, 'expected view release row from endBorrow cleanup action');
  assert.equal(releaseRow.state, 'Active');
  assert.equal(releaseRow.line, 21);
});

test('recorded scalar_and_roles fixture: ins loan resolves quoted owner and preserves source line', () => {
  const fixture = loadFixture('scalar_and_roles.json');
  const snapshot = buildOwnershipGraph(fixture.memoryGraph, fixture.semanticModel, 'scalar_and_roles.act');

  const loanRow = snapshot.rows.find(r => r.kind === 'loan' && r.bindingName === 'buf');
  assert.ok(loanRow, 'expected ins loan row for buf');
  assert.equal(loanRow.bindingId, 'binding:4');
  assert.equal(loanRow.role, 'ins');
  assert.equal(loanRow.state, 'Suspended');
  assert.equal(loanRow.summary, 'ins buf -> touch(buf:)');
  assert.equal(loanRow.line, 22);
});

test('recorded invalid_file fixture and unavailable answer show server reason and zero rows', () => {
  const invalidFixture = loadFixture('invalid_file.json');
  const invalidSnapshot = buildOwnershipGraph(invalidFixture.memoryGraph, invalidFixture.semanticModel, 'broken.act');
  assert.equal(invalidSnapshot.state, 'invalid');
  assert.equal(invalidSnapshot.rows.length, 0);
  assert.match(invalidSnapshot.reason || '', /semantic model unavailable/i);
  assert.match(invalidSnapshot.reason || '', /file that checks/i);

  const unavailableSnapshot = buildOwnershipGraph(
    {
      schemaVersion: 1,
      state: 'unavailable',
      complete: false,
      reason: 'document is not open',
      nodes: [],
      edges: [],
      transitions: [],
    },
    undefined,
    'closed.act',
  );
  assert.equal(unavailableSnapshot.state, 'unavailable');
  assert.equal(unavailableSnapshot.rows.length, 0);
  assert.match(unavailableSnapshot.reason || '', /document is not open/i);
  assert.match(unavailableSnapshot.reason || '', /file that checks/i);
});

test('unknown schemaVersion returns unavailable with update-extension message', () => {
  const snapshot = buildOwnershipGraph(
    {
      schemaVersion: 99,
      state: 'available',
      nodes: [],
      edges: [],
      transitions: [],
    },
    undefined,
    'future.act',
  );
  assert.equal(snapshot.state, 'unavailable');
  assert.equal(snapshot.rows.length, 0);
  assert.match(snapshot.reason || '', /schemaVersion\s+99/i);
  assert.match(snapshot.reason || '', /update/i);
});

test('ADR-0128 transitions render each event kind with cause span and keep unknown kinds by name', () => {
  const memoryGraph = {
    schemaVersion: 1,
    state: 'available',
    nodes: [
      {
        id: 'binding:0',
        kind: 'binding',
        name: 'buf',
        role: 'erg',
        state: 'Moved',
        range: { start: { line: 2, character: 2 }, end: { line: 2, character: 26 } },
      },
    ],
    edges: [],
    transitions: [
      // Declaration entry from current server (must not duplicate bind row).
      {
        node: 'binding:0',
        from: null,
        to: 'Active',
        range: { start: { line: 2, character: 2 }, end: { line: 2, character: 26 } },
        source: 'semantic-analysis',
      },
      {
        node: 'binding:0',
        kind: 'frozen',
        from: 'Active',
        to: 'Frozen',
        range: { start: { line: 3, character: 4 }, end: { line: 3, character: 20 } },
      },
      {
        node: 'binding:0',
        kind: 'released',
        from: 'Frozen',
        to: 'Active',
        range: { start: { line: 4, character: 2 }, end: { line: 4, character: 3 } },
      },
      {
        node: 'binding:0',
        kind: 'loaned',
        from: 'Active',
        to: 'Suspended',
        cause: { callee: 'mutate', parameter: 'buf' },
        range: { start: { line: 5, character: 2 }, end: { line: 5, character: 24 } },
      },
      {
        node: 'binding:0',
        kind: 'returned',
        from: 'Suspended',
        to: 'Active',
        range: { start: { line: 5, character: 24 }, end: { line: 5, character: 25 } },
      },
      {
        node: 'binding:0',
        kind: 'moved',
        from: 'Active',
        to: 'Moved',
        cause: { callee: 'finish', parameter: 'buf' },
        range: { start: { line: 6, character: 2 }, end: { line: 6, character: 24 } },
      },
      {
        node: 'binding:0',
        kind: 'reinitialized',
        from: 'Moved',
        to: 'Active',
        range: { start: { line: 7, character: 2 }, end: { line: 7, character: 18 } },
      },
      {
        node: 'binding:0',
        kind: 'restored',
        from: 'Active',
        to: 'Active',
        range: { start: { line: 8, character: 2 }, end: { line: 8, character: 10 } },
      },
      {
        node: 'binding:0',
        kind: 'joined',
        from: 'Active',
        to: 'Active',
        range: { start: { line: 9, character: 2 }, end: { line: 9, character: 3 } },
      },
      {
        node: 'binding:0',
        kind: 'dropped',
        from: 'Active',
        to: 'Dropped',
        range: { start: { line: 10, character: 2 }, end: { line: 10, character: 12 } },
      },
      {
        node: 'binding:0',
        kind: 'custom_future_event',
        from: 'Dropped',
        to: 'CustomState',
        range: { start: { line: 11, character: 2 }, end: { line: 11, character: 14 } },
      },
    ],
  };

  const semanticModel = {
    state: 'available',
    bindings: [{ index: 0, name: 'buf', role: 'erg', type: 'Buffer', ownership: 'Moved' }],
  };

  const snapshot = buildOwnershipGraph(memoryGraph, semanticModel, 'history.act');
  assert.equal(snapshot.state, 'available');

  // 1 declaration bind row + 10 ADR-0128 transition events (declaration transition skipped).
  assert.equal(snapshot.rows.length, 11);

  const movedRow = snapshot.rows.find(r => r.line === 7 && r.role === 'dat');
  assert.ok(movedRow, 'expected moved transition row');
  assert.equal(movedRow.state, 'Moved');
  assert.match(movedRow.summary, /finish\(buf:\)/);

  const unknownRow = snapshot.rows.find(r => r.line === 12);
  assert.ok(unknownRow, 'unknown transition kind must be shown, not dropped');
  assert.match(unknownRow.summary, /custom_future_event/);
  assert.equal(unknownRow.state, 'CustomState');
});

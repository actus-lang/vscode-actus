const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const {
  buildOwnershipGraph,
} = require('../../out/ownership/ownershipGraphModel.js');
const ownershipTransitions = require('../../out/ownership/ownershipTransitions.js');

function loadFixture(name) {
  const filePath = path.join(__dirname, 'fixtures', name);
  return JSON.parse(fs.readFileSync(filePath, 'utf8'));
}

test('recorded history_roles fixture: dat argument shows moved row with callee, parameter, and state change', () => {
  const fixture = loadFixture('history_roles.json');
  const snapshot = buildOwnershipGraph(fixture.memoryGraph, fixture.semanticModel, 'history_roles.act');

  assert.equal(snapshot.state, 'available');
  const movedRows = snapshot.rows.filter(r => r.bindingId === 'binding:7' && r.kind === 'transfer');
  assert.equal(movedRows.length, 1);
  assert.equal(movedRows[0].role, 'dat');
  assert.equal(movedRows[0].state, 'Moved');
  assert.match(movedRows[0].summary, /take\(bytes:\)/);
  assert.match(movedRows[0].detail || '', /Active -> Moved/);
  assert.equal(movedRows[0].line, 31);
});

test('recorded history_roles fixture: abs view shows frozen then released without duplicating view nodes', () => {
  const fixture = loadFixture('history_roles.json');
  const snapshot = buildOwnershipGraph(fixture.memoryGraph, fixture.semanticModel, 'history_roles.act');

  const frozenRows = snapshot.rows.filter(r => r.bindingId === 'binding:7' && r.kind === 'view');
  assert.equal(frozenRows.length, 1, 'should render frozen history event without duplicating view node');
  assert.equal(frozenRows[0].role, 'abs');
  assert.equal(frozenRows[0].state, 'Frozen');
  assert.match(frozenRows[0].detail || '', /Active -> Frozen/);
  assert.equal(frozenRows[0].line, 27);

  const releasedRows = snapshot.rows.filter(
    r => r.bindingId === 'binding:7' && r.role === 'abs' && r.state === 'Active',
  );
  assert.equal(releasedRows.length, 1, 'should render released history event without duplicating endBorrow');
  assert.match(releasedRows[0].detail || '', /Frozen -> Active/);
  assert.equal(releasedRows[0].line, 29);
});

test('recorded history_roles fixture: ins loan shows loaned then returned, including scalar ins without ownership lane', () => {
  const fixture = loadFixture('history_roles.json');
  const snapshot = buildOwnershipGraph(fixture.memoryGraph, fixture.semanticModel, 'history_roles.act');

  // Buffer ins loan: mutate(buf:)
  const bufLoaned = snapshot.rows.filter(r => r.bindingId === 'binding:7' && r.kind === 'loan');
  assert.equal(bufLoaned.length, 1, 'should render loaned history event without duplicating loan node');
  assert.equal(bufLoaned[0].role, 'ins');
  assert.equal(bufLoaned[0].state, 'Suspended');
  assert.match(bufLoaned[0].summary, /mutate\(buf:\)/);
  assert.match(bufLoaned[0].detail || '', /Active -> Suspended/);
  assert.equal(bufLoaned[0].line, 30);

  const bufReturned = snapshot.rows.filter(
    r => r.bindingId === 'binding:7' && r.role === 'ins' && r.state === 'Active',
  );
  assert.equal(bufReturned.length, 1);
  assert.match(bufReturned[0].detail || '', /Suspended -> Active/);

  // Scalar u64 ins loan: bump(counter: ins request_id)
  const scalarLoaned = snapshot.rows.filter(r => r.bindingId === 'binding:5' && r.kind === 'loan');
  assert.equal(scalarLoaned.length, 1);
  assert.equal(scalarLoaned[0].isScalar, true);
  assert.equal(scalarLoaned[0].state, 'Suspended');
  assert.match(scalarLoaned[0].summary, /bump\(counter:\)/);
  assert.equal(
    (scalarLoaned[0].railsBelow ?? []).some(r => r.bindingId === 'binding:5'),
    false,
    'scalar ins loan must not allocate an ownership rail',
  );

  const scalarReturned = snapshot.rows.filter(
    r => r.bindingId === 'binding:5' && r.role === 'ins' && r.state === 'Active',
  );
  assert.equal(scalarReturned.length, 1);
  assert.equal(scalarReturned[0].isScalar, true);
});

test('recorded history_roles fixture: explicit drop shows dropped event with cause', () => {
  const fixture = loadFixture('history_roles.json');
  const snapshot = buildOwnershipGraph(fixture.memoryGraph, fixture.semanticModel, 'history_roles.act');

  const droppedRow = snapshot.rows.find(
    r => r.bindingId === 'binding:3' && r.state === 'Dropped' && r.line === 16,
  );
  assert.ok(droppedRow, 'expected explicit drop transition for bytes');
  assert.equal(droppedRow.role, 'drop');
  assert.match(droppedRow.detail || '', /Active -> Dropped/);
});

test('recorded branch_and_loop fixture: if branch shows restored and loop shows joined', () => {
  const fixture = loadFixture('branch_and_loop.json');
  const snapshot = buildOwnershipGraph(fixture.memoryGraph, fixture.semanticModel, 'branch_and_loop.act');

  assert.equal(snapshot.state, 'available');
  const restoredRow = snapshot.rows.find(r => r.summary.startsWith('restored ') && r.bindingName === 'data');
  assert.ok(restoredRow, 'expected restored event for if branch');
  assert.equal(restoredRow.state, 'Active');
  assert.match(restoredRow.detail || '', /if/i);
  assert.match(restoredRow.detail || '', /Moved -> Active/);

  const joinedRow = snapshot.rows.find(r => r.summary.startsWith('joined ') && r.bindingName === 'item');
  assert.ok(joinedRow, 'expected joined event after loop');
  assert.equal(joinedRow.state, 'Moved');
  assert.match(joinedRow.detail || '', /loop/i);
  assert.match(joinedRow.detail || '', /Active -> Moved/);
});

test('recorded scalar_and_buffer fixture: Int, u64, Bool use server scalar flag with no compiler cleanup, and Buffer/struct drop in LIFO order', () => {
  const fixture = loadFixture('scalar_and_buffer.json');
  // Pass semanticModel as undefined to prove scalar detection uses server `node.scalar: true` directly.
  const snapshot = buildOwnershipGraph(fixture.memoryGraph, undefined, 'scalar_and_buffer.act');

  assert.equal(snapshot.state, 'available');
  for (const scalarName of ['count', 'request_id', 'ready']) {
    const bindRow = snapshot.rows.find(r => r.bindingName === scalarName);
    assert.ok(bindRow, `expected value row for scalar ${scalarName}`);
    assert.equal(bindRow.kind, 'value');
    assert.equal(bindRow.state, 'Value');
    assert.equal(bindRow.isScalar, true);
    assert.equal(
      snapshot.rows.some(r => r.bindingName === scalarName && r.kind === 'cleanup'),
      false,
      `scalar ${scalarName} must have no cleanup row (#182 filter)`,
    );
    assert.equal(
      (bindRow.railsBelow ?? []).some(r => r.bindingId === bindRow.bindingId),
      false,
      `scalar ${scalarName} must not allocate an ownership rail`,
    );
  }

  const cleanupRows = snapshot.rows.filter(r => r.kind === 'cleanup');
  assert.deepEqual(
    cleanupRows.map(r => r.summary),
    ['drop packet', 'drop first'],
  );
  assert.equal(cleanupRows[0].line, 13);
  assert.equal(cleanupRows[1].line, 13);
  assert.equal(
    'shouldSkipScalarCleanupBug182' in ownershipTransitions,
    false,
    'bug #182 scalar cleanup filter must be removed now that Actus 0.3.0 omits scalars from cleanup plans',
  );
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

test('unknown transition event kind and unknown cause kind are shown by name, never dropped', () => {
  const memoryGraph = {
    schemaVersion: 1,
    state: 'available',
    nodes: [
      {
        id: 'binding:0',
        kind: 'binding',
        name: 'buf',
        role: 'erg',
        state: 'Active',
        scalar: false,
        range: { start: { line: 2, character: 2 }, end: { line: 2, character: 26 } },
      },
    ],
    edges: [],
    transitions: [
      {
        node: 'binding:0',
        from: null,
        to: 'Active',
        range: { start: { line: 2, character: 2 }, end: { line: 2, character: 26 } },
        source: 'semantic-analysis',
      },
      {
        node: 'binding:0',
        kind: 'custom_future_event',
        from: { ownership: 'Active', access: 'Mutable' },
        to: { ownership: 'CustomState', access: 'Mutable' },
        range: { start: { line: 4, character: 2 }, end: { line: 4, character: 14 } },
        cause: { kind: 'futureCauseKind', callee: 'next_op', parameter: 'buf' },
        source: 'ownership-history',
      },
    ],
  };

  const snapshot = buildOwnershipGraph(memoryGraph, undefined, 'future_events.act');
  assert.equal(snapshot.state, 'available');
  assert.equal(snapshot.rows.length, 2);

  const eventRow = snapshot.rows[1];
  assert.match(eventRow.summary, /custom_future_event/);
  assert.match(eventRow.detail || '', /futureCauseKind/);
  assert.match(eventRow.detail || '', /Active -> CustomState/);
  assert.equal(eventRow.state, 'CustomState');
  assert.equal(eventRow.line, 5);
});

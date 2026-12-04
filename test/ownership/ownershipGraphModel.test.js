const assert = require('node:assert/strict');
const test = require('node:test');

const {
  buildOwnershipGraph,
  filterOwnershipRows,
  findBindingAtPosition,
} = require('../../out/ownership/ownershipGraphModel.js');
const {
  analyzeActusSourceOwnership,
} = require('../../out/ownership/sourceOwnershipAnalyzer.js');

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
  assert.equal(invalid.reason, 'parse error');
});

test('source ownership analyzer extracts erg, abs, ins, dat, case dat, and scope drops for multi-file modules', () => {
  const source = [
    '"""Docstring with erg fake: Int = 0"""',
    'verb file_training_metrics(dat metrics: TrainingMetrics) -> teaching::TeachingMetrics {',
    '  erg request_id: u64 = 0u64;',
    '  return training_metrics_to_teaching(',
    '    metrics: abs metrics,',
    '    request_id: erg request_id',
    '  );',
    '}',
    'verb train(ins brain: Brain, abs record: Buffer) {',
    '  erg adapted = adapt(input: abs record);',
    '  case dat adapted {',
    '    Result.Ok(_) => {},',
    '  };',
    '}',
  ].join('\n');

  const snapshot = analyzeActusSourceOwnership(source, 'flush.act');
  assert.equal(snapshot.state, 'available');
  assert.equal(snapshot.bindings.some(b => b.name === 'fake'), false, 'must ignore docstrings');
  assert.equal(snapshot.bindings.map(b => b.name).join(','), 'metrics,request_id,brain,record,adapted');
  assert.equal(snapshot.rows.some(r => r.role === 'abs' && r.summary.includes('metrics -> training_metrics_to_teaching(metrics:)')), true);
  assert.equal(snapshot.rows.some(r => r.role === 'dat' && r.summary === 'case dat adapted'), true);
  assert.equal(snapshot.rows.some(r => r.role === 'drop' && r.summary.includes('request_id')), false);
  assert.equal(snapshot.rows.some(r => r.role === 'drop' && r.summary.includes('metrics')), true);

  // Verify GitLens topology: verb trunks sit on lane 0, abs views fork out & merge back,
  // derived bindings branch from their parent's lane, and drops merge back to trunk 0.
  const verbRows = snapshot.rows.filter(r => r.kind === 'verb');
  assert.equal(verbRows.length, 2);
  assert.equal(verbRows.every(r => r.lane === 0), true);

  const absRow = snapshot.rows.find(r => r.kind === 'view' && r.bindingName === 'metrics');
  const metricsBind = snapshot.rows.find(r => r.kind === 'bind' && r.bindingName === 'metrics');
  assert.ok(absRow && metricsBind);
  assert.equal(absRow.lane, metricsBind.lane, 'abs view sits cleanly on its owner lane without crossing other lanes');

  const adaptedBind = snapshot.rows.find(r => r.kind === 'bind' && r.bindingName === 'adapted');
  const recordBind = snapshot.rows.find(r => r.kind === 'bind' && r.bindingName === 'record');
  assert.ok(adaptedBind && recordBind);
  assert.equal(adaptedBind.parentLane, recordBind.lane, 'derived binding should branch from record lane');

  const dropRow = snapshot.rows.find(r => r.kind === 'cleanup' && r.bindingName === 'metrics');
  assert.ok(dropRow);
  assert.equal(dropRow.mergeToLane, undefined, 'scope drop ends cleanly at its badge with no trailing line');
  assert.equal(
    (dropRow.railsBelow ?? []).some(r => r.bindingId === dropRow.bindingId),
    false,
    'dropped binding must not continue below its drop row',
  );
});

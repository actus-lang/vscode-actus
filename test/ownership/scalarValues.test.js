const assert = require('node:assert/strict');
const test = require('node:test');

const { isScalarType } = require('../../out/ownership/ownershipGraphModel.js');
const { analyzeActusSourceOwnership } = require('../../out/ownership/sourceOwnershipAnalyzer.js');

/// REQ-COPY-0017
test('identifies exact Actus scalar types without guessing unknown types', () => {
  assert.equal(typeof isScalarType, 'function', 'isScalarType must be exported');
  for (const scalar of ['Int', 'Bool', 'Usize', 'u1', 'u8', 'u64', 'u128', 'i1', 'i32', 'i128', 'f32', 'f64']) {
    assert.equal(isScalarType(scalar), true, `expected ${scalar} to be scalar`);
  }
  for (const nonScalar of ['u0', 'u129', 'i0', 'i129', 'Buffer', 'String', 'TrainingMetrics', '', undefined]) {
    assert.equal(isScalarType(nonScalar), false, `expected ${String(nonScalar)} to be non-scalar`);
  }
});

/// REQ-COPY-0017, REQ-CLEAN-0053
test('scalar erg binding is shown as a Value with no scope-exit drop and no ownership rail', () => {
  const source = [
    'verb compute() -> u64 {',
    '  erg count: u64 = 42u64;',
    '  return count;',
    '}',
  ].join('\n');

  const snapshot = analyzeActusSourceOwnership(source, 'compute.act');
  const countRows = snapshot.rows.filter(row => row.bindingName === 'count');
  assert.equal(countRows.length, 1);
  assert.equal(countRows[0].kind, 'value');
  assert.equal(countRows[0].state, 'Value');
  assert.equal(snapshot.rows.some(row => row.role === 'drop' && row.bindingName === 'count'), false);
  assert.equal(
    (countRows[0].railsBelow ?? []).some(rail => rail.bindingId === countRows[0].bindingId),
    false,
    'scalar binding must not allocate an ownership rail',
  );
});

/// REQ-COPY-0018, REQ-COPY-0019
test('scalar arguments with erg, abs, dat, and ins show value semantics and keep binding usable', () => {
  const source = [
    'verb use_scalars(erg n: Int) -> Int {',
    '  observe(x: abs n);',
    '  give_erg(x: erg n);',
    '  give_dat(x: dat n);',
    '  bump(x: ins n);',
    '  return n;',
    '}',
  ].join('\n');

  const snapshot = analyzeActusSourceOwnership(source, 'scalars.act');
  const binding = snapshot.bindings.find(b => b.name === 'n');
  assert.ok(binding);
  assert.equal(binding.state, 'Value');

  const absRow = snapshot.rows.find(r => r.role === 'abs' && r.bindingName === 'n');
  const ergCallRow = snapshot.rows.find(r => r.role === 'erg' && r.summary.includes('give_erg'));
  const datCallRow = snapshot.rows.find(r => r.role === 'dat' && r.summary.includes('give_dat'));
  const insRow = snapshot.rows.find(r => r.role === 'ins' && r.bindingName === 'n');

  assert.ok(absRow && ergCallRow && datCallRow && insRow);
  for (const row of [absRow, ergCallRow, datCallRow, insRow]) {
    assert.equal(row.kind, 'value');
    assert.equal(row.state, 'Value');
    assert.equal(
      (row.railsBelow ?? []).some(rail => rail.bindingId === row.bindingId),
      false,
      'scalar argument must not allocate an ownership rail',
    );
  }
  assert.equal(absRow.detail, 'Read-only value (copied, caller keeps it)');
  assert.equal(ergCallRow.detail, 'Value given to the callee (copied, caller keeps it)');
  assert.equal(datCallRow.detail, 'Value given to the callee (copied, caller keeps it)');
  assert.equal(insRow.detail, 'Updated in place for the call');
  assert.equal(snapshot.rows.some(r => r.role === 'drop' && r.bindingName === 'n'), false);
});

/// REQ-CLEAN-0053
test('Buffer and struct bindings in the same verb as a scalar still get LIFO drops', () => {
  const source = [
    'verb mixed() -> Int {',
    '  erg first: Buffer = Buffer[4];',
    '  erg count: u32 = 1u32;',
    '  erg second: Record = make_record();',
    '  return 0;',
    '}',
  ].join('\n');

  const snapshot = analyzeActusSourceOwnership(source, 'mixed.act');
  const dropNames = snapshot.rows.filter(r => r.role === 'drop').map(r => r.bindingName);
  assert.deepEqual(dropNames, ['second', 'first']);
});

/// REQ-COPY-0017, REQ-COPY-0019, REQ-CLEAN-0053
test('file_training_metrics fixture drops non-scalars in LIFO order and never drops scalar request_id', () => {
  const source = [
    'verb file_training_metrics(dat metrics: TrainingMetrics) -> TeachingMetrics {',
    '  erg request_id: u64 = 0u64;',
    '  erg text_modality: AdapterModality = AdapterModality.Text;',
    '  erg file_transport: TeachingTransport = TeachingTransport.File;',
    '  return training_metrics_to_teaching(',
    '    metrics: abs metrics,',
    '    request_id: erg request_id,',
    '    modality: abs text_modality,',
    '    transport: abs file_transport',
    '  );',
    '}',
  ].join('\n');

  const snapshot = analyzeActusSourceOwnership(source, 'flush.act');
  const dropNames = snapshot.rows.filter(r => r.role === 'drop').map(r => r.bindingName);
  assert.deepEqual(dropNames, ['file_transport', 'text_modality', 'metrics']);
  assert.equal(dropNames.includes('request_id'), false);

  const reqCall = snapshot.rows.find(r => r.bindingName === 'request_id' && r.summary.includes('training_metrics_to_teaching'));
  assert.ok(reqCall);
  assert.equal(reqCall.kind, 'value');
  assert.equal(reqCall.state, 'Value');
  assert.equal(reqCall.detail, 'Value given to the callee (copied, caller keeps it)');
});

/// REQ-COPY-0017
test('untyped local binding is not guessed to be scalar and keeps resource behavior', () => {
  const source = [
    'verb untyped_check() -> Int {',
    '  erg unknown = make_something();',
    '  return 0;',
    '}',
  ].join('\n');

  const snapshot = analyzeActusSourceOwnership(source, 'untyped.act');
  const bindRow = snapshot.rows.find(r => r.kind === 'bind' && r.bindingName === 'unknown');
  assert.ok(bindRow);
  assert.equal(bindRow.state, 'Active');
  assert.equal(snapshot.rows.some(r => r.role === 'drop' && r.bindingName === 'unknown'), true);
});

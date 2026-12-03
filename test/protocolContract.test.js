const assert = require('node:assert/strict');
const test = require('node:test');

const {
  ACTUS_LSP_PROTOCOL_VERSION,
  ACTUS_LSP_SCHEMA_VERSION,
  initializationOptions,
} = require('../out/protocolContract.js');

test('initialization options advertise the versioned Actus contract', () => {
  const options = initializationOptions('x86_64-pc-windows-msvc', 'release', ['std', 'filesystem']);

  assert.equal(options.target, 'x86_64-pc-windows-msvc');
  assert.equal(options.profile, 'release');
  assert.deepEqual(options.features, ['std', 'filesystem']);
  assert.equal(options.actus.protocolVersion, ACTUS_LSP_PROTOCOL_VERSION);
  assert.equal(options.actus.schemaVersion, ACTUS_LSP_SCHEMA_VERSION);
  assert.ok(options.actus.capabilities.includes('semanticModel'));
  assert.ok(options.actus.capabilities.includes('memoryGraph'));
  assert.ok(options.actus.capabilities.includes('sourceWorkflow'));
});

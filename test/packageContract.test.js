const assert = require('node:assert/strict');
const test = require('node:test');

const { validateLanguageServerContract } = require('../out/compatibility/packageContract.js');

const compatibleResult = {
  serverInfo: { version: '0.1.0' },
  actus: { protocolVersion: 1, schemaVersion: 1 },
};

test('accepts the minimum supported compiler and LSP contract', () => {
  assert.equal(validateLanguageServerContract(compatibleResult), undefined);
});

test('accepts a newer compiler with the same protocol contract', () => {
  assert.equal(validateLanguageServerContract({
    serverInfo: { version: '0.2.4' },
    actus: { protocolVersion: 1, schemaVersion: 1 },
  }), undefined);
});

test('rejects an older compiler or incompatible protocol contract', () => {
  assert.match(validateLanguageServerContract({
    serverInfo: { version: '0.0.9' },
    actus: { protocolVersion: 1, schemaVersion: 1 },
  }) ?? '', /compiler/);
  assert.match(validateLanguageServerContract({
    serverInfo: { version: '0.1.0' },
    actus: { protocolVersion: 2, schemaVersion: 1 },
  }) ?? '', /protocol/);
  assert.match(validateLanguageServerContract({
    serverInfo: { version: '0.1.0' },
    actus: { protocolVersion: 1, schemaVersion: 2 },
  }) ?? '', /schema/);
});

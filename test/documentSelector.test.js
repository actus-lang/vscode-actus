const assert = require('node:assert/strict');
const test = require('node:test');

const { actusDocumentSelector } = require('../out/documentSelector.js');

test('selects saved and unsaved Actus documents for synchronization', () => {
  assert.deepEqual(actusDocumentSelector(), [
    { scheme: 'file', language: 'actus' },
    { scheme: 'untitled', language: 'actus' },
  ]);
});

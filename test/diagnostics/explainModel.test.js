const assert = require('node:assert/strict');
const test = require('node:test');

const {
  extractDiagnosticCode,
  normalizeDiagnosticCode,
  parseExplainOutput,
  renderExplainDocument,
} = require('../../out/diagnostics/explainModel.js');

test('normalizes and extracts Actus E#### diagnostic codes', () => {
  assert.equal(normalizeDiagnosticCode('e1140'), 'E1140');
  assert.equal(normalizeDiagnosticCode('error[E1003] at 4:9'), 'E1003');
  assert.equal(normalizeDiagnosticCode('not-a-code'), undefined);

  assert.equal(extractDiagnosticCode('E1201', 'some error'), 'E1201');
  assert.equal(extractDiagnosticCode({ value: 'e1202' }, 'some error'), 'E1202');
  assert.equal(extractDiagnosticCode(undefined, 'E1003: undeclared identifier'), 'E1003');
  assert.equal(extractDiagnosticCode(undefined, 'generic error'), undefined);
});

test('parses actus explain JSON output and renders Markdown document', () => {
  const json = JSON.stringify({
    schema_version: 1,
    command: 'explain',
    code: 'E1140',
    title: 'Use after dat move',
    markdown: 'A binding transferred with `dat` is no longer active.',
  });
  const entry = parseExplainOutput(json, 'E1140');
  assert.equal(entry.code, 'E1140');
  assert.equal(entry.title, 'Use after dat move');
  assert.match(renderExplainDocument(entry), /^# E1140: Use after dat move/);
});

test('falls back cleanly to plain text output when actus explain returns text', () => {
  const entry = parseExplainOutput('E1140 explanation body', 'E1140');
  assert.equal(entry.code, 'E1140');
  assert.match(renderExplainDocument(entry), /E1140 explanation body/);
});

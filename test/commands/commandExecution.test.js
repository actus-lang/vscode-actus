const assert = require('node:assert/strict');
const test = require('node:test');

const { parseActusDiagnostics } = require('../../out/commands/commandExecution.js');

test('parses Actus diagnostics into editor locations', () => {
  const diagnostics = parseActusDiagnostics(
    '/workspace/src/main.act: error[E1003] at 4:9: undeclared identifier `missing`\n',
    '/workspace',
  );
  assert.deepEqual(diagnostics, [{
    filePath: '/workspace/src/main.act',
    line: 4,
    column: 9,
    code: 'E1003',
    message: 'undeclared identifier `missing`',
  }]);
});

test('ignores compiler progress and non-Actus output', () => {
  assert.deepEqual(parseActusDiagnostics('checked successfully\nerror: unable to start\n'), []);
});

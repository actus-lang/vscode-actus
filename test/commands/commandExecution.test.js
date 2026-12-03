const assert = require('node:assert/strict');
const path = require('node:path');
const test = require('node:test');

const { parseActusDiagnostics } = require('../../out/commands/commandExecution.js');

test('parses Actus diagnostics into editor locations', () => {
  const workspaceRoot = path.resolve('/workspace');
  const expectedFile = path.join(workspaceRoot, 'src', 'main.act');
  const diagnostics = parseActusDiagnostics(
    `${expectedFile}: error[E1003] at 4:9: undeclared identifier \`missing\`\n`,
    workspaceRoot,
  );
  assert.deepEqual(diagnostics, [{
    filePath: expectedFile,
    line: 4,
    column: 9,
    code: 'E1003',
    message: 'undeclared identifier `missing`',
  }]);
});

test('ignores compiler progress and non-Actus output', () => {
  assert.deepEqual(parseActusDiagnostics('checked successfully\nerror: unable to start\n'), []);
});

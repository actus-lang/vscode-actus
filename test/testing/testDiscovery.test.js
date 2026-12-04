const assert = require('node:assert/strict');
const test = require('node:test');

const {
  buildActusTestArgs,
  colorizeActusTestOutput,
  discoverMetaTests,
  matchTestResult,
  parseActusTestOutput,
} = require('../../out/testing/testDiscovery.js');

test('discovers meta test verbs while ignoring docstrings, comments, and regular verbs', () => {
  const source = [
    '"""',
    'meta test',
    'verb fake_in_docstring() {}',
    '"""',
    '# meta test',
    '# verb fake_in_comment() {}',
    'verb helper() -> Int { return 0; }',
    'meta test',
    'meta effect(',
    '  "filesystem",',
    '  "blocking"',
    ')',
    'verb test_read_record() -> Unit {}',
    'meta test verb test_inline() -> Unit {}',
  ].join('\n');

  const discovered = discoverMetaTests(source);
  assert.deepEqual(
    discovered.map(entry => ({ name: entry.name, line: entry.line })),
    [
      { name: 'test_read_record', line: 12 },
      { name: 'test_inline', line: 13 },
    ],
  );
});

test('parses actus test runner ok and FAILED lines including ANSI colors and durations', () => {
  const output = [
    'running 2 tests (0 filtered)',
    'test math::test_add ... \x1b[32mok (12 ms, exit code 0)\x1b[0m',
    'test math::test_overflow ... \x1b[31mFAILED (4 ms, exit code 1): assertion failed\x1b[0m',
  ].join('\n');

  const parsed = parseActusTestOutput(output);
  assert.equal(parsed.length, 2);
  assert.deepEqual(parsed[0], {
    moduleName: 'math',
    testName: 'test_add',
    passed: true,
    durationMs: 12,
    detail: '12 ms, exit code 0',
  });
  assert.equal(parsed[1].testName, 'test_overflow');
  assert.equal(parsed[1].passed, false);
  assert.equal(parsed[1].durationMs, 4);
  assert.match(parsed[1].detail, /assertion failed/);
});

test('builds actus test CLI arguments for suite, file, and exact single-test runs', () => {
  assert.deepEqual(buildActusTestArgs({}), ['test']);
  assert.deepEqual(buildActusTestArgs({ filePath: 'tests/math.act' }), ['test', '--file', 'tests/math.act']);
  assert.deepEqual(
    buildActusTestArgs({ filePath: 'tests/math.act', testName: 'test_add', exact: true }),
    ['test', '--file', 'tests/math.act', 'test_add', '--exact'],
  );
  assert.deepEqual(
    buildActusTestArgs({ filePath: 'tests/math.act', profile: 'release' }),
    ['test', '--file', 'tests/math.act', '--profile', 'release'],
  );
});

test('matches test results by module path and verb name when two files share the same verb name', () => {
  const output = [
    'running 2 tests (0 filtered)',
    'test alpha::test_same ... ok (10 ms, exit code 0)',
    'test tests::test_same ... FAILED (12 ms, exit code 1)',
  ].join('\n');

  const parsed = parseActusTestOutput(output);
  const alphaResult = matchTestResult(parsed, 'src/alpha/tests/a.act', 'test_same');
  assert.ok(alphaResult, 'expected match for src/alpha/tests/a.act');
  assert.equal(alphaResult.moduleName, 'alpha');
  assert.equal(alphaResult.passed, true);

  const rootTestsResult = matchTestResult(parsed, 'tests/first.act', 'test_same');
  assert.ok(rootTestsResult, 'expected match for tests/first.act');
  assert.equal(rootTestsResult.moduleName, 'tests');
  assert.equal(rootTestsResult.passed, false);
});

test('colorizes ok and FAILED Actus test output lines with ANSI colors', () => {
  const colored = colorizeActusTestOutput(
    'test tests::t1 ... ok (10 ms, exit code 0)\ntest tests::t2 ... FAILED (4 ms, exit code 1)\ntest result: ok. 1 passed; 0 failed\n',
  );
  assert.match(colored, /\x1b\[32mok \(10 ms, exit code 0\)\x1b\[0m/);
  assert.match(colored, /\x1b\[31mFAILED \(4 ms, exit code 1\)\x1b\[0m/);
  assert.match(colored, /test result: \x1b\[32mok\.\x1b\[0m/);
});

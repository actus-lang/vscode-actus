const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');

const {
  buildActusTestArgs,
  classifyTestOutcome,
  colorizeActusTestOutput,
  discoverMetaTests,
  findActusProjectRoot,
  matchTestResult,
  parseActusTestOutput,
  planTestRuns,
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

test('resolves nearest Actus.toml ancestor as project root and passes --file relative to it', () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'actus-nested-root-'));
  try {
    fs.writeFileSync(path.join(workspace, 'Actus.toml'), '[package]\nname = "root"\n');
    const nestedRoot = path.join(workspace, 'examples', 'hierarchical_modules');
    const nestedFile = path.join(nestedRoot, 'tests', 'smoke.act');
    fs.mkdirSync(path.dirname(nestedFile), { recursive: true });
    fs.writeFileSync(path.join(nestedRoot, 'Actus.toml'), '[package]\nname = "hier"\n');
    fs.writeFileSync(nestedFile, 'meta test\nverb test_smoke() -> Int { return 0; }\n');

    const resolvedRoot = findActusProjectRoot(nestedFile, workspace);
    assert.equal(resolvedRoot, nestedRoot);

    const plans = planTestRuns(
      [{ item: 't1', filePath: nestedFile, testName: 'test_smoke' }],
      { workspaceRoot: workspace },
    );
    assert.equal(plans.length, 1);
    assert.equal(plans[0].cwd, nestedRoot);
    assert.deepEqual(plans[0].args, ['test', '--file', 'tests/smoke.act', 'test_smoke', '--exact']);
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
});

test('groups two projects in one workspace into two separate runs with their own working directories', () => {
  const workspace = fs.mkdtempSync(path.join(os.tmpdir(), 'actus-multi-proj-'));
  try {
    const projA = path.join(workspace, 'proj_a');
    const projB = path.join(workspace, 'examples', 'proj_b');
    const fileA = path.join(projA, 'tests', 'a.act');
    const fileB = path.join(projB, 'tests', 'b.act');
    fs.mkdirSync(path.dirname(fileA), { recursive: true });
    fs.mkdirSync(path.dirname(fileB), { recursive: true });
    fs.writeFileSync(path.join(projA, 'Actus.toml'), '[package]\nname = "a"\n');
    fs.writeFileSync(path.join(projB, 'Actus.toml'), '[package]\nname = "b"\n');
    fs.writeFileSync(fileA, 'meta test\nverb test_a() -> Int { return 0; }\n');
    fs.writeFileSync(fileB, 'meta test\nverb test_b() -> Int { return 0; }\n');

    const plans = planTestRuns(
      [
        { item: 'a', filePath: fileA, testName: 'test_a' },
        { item: 'b', filePath: fileB, testName: 'test_b' },
      ],
      { workspaceRoot: workspace, profile: 'debug' },
    );
    assert.equal(plans.length, 2);
    assert.equal(plans[0].cwd, projA);
    assert.deepEqual(plans[0].args, ['test', '--file', 'tests/a.act', 'test_a', '--exact', '--profile', 'debug']);
    assert.equal(plans[1].cwd, projB);
    assert.deepEqual(plans[1].args, ['test', '--file', 'tests/b.act', 'test_b', '--exact', '--profile', 'debug']);
  } finally {
    fs.rmSync(workspace, { recursive: true, force: true });
  }
});

test('marks selected test errored (never passed) when CLI output reports running 0 tests', () => {
  const cliOutput = [
    'running 0 tests (15 filtered)',
    'test result: ok. 0 passed; 0 failed; finished in 0 ms',
  ].join('\n');
  const parsed = parseActusTestOutput(cliOutput);
  const outcome = classifyTestOutcome(
    parsed,
    { relFilePath: 'tests/smoke.act', testName: 'test_smoke' },
    {
      command: 'actus',
      args: ['test', '--file', 'tests/smoke.act', 'test_smoke', '--exact'],
      cwd: '/workspace/examples/hierarchical_modules',
      exitCode: 0,
      output: cliOutput,
    },
  );
  assert.equal(outcome.status, 'errored');
  assert.match(outcome.message || '', /actus test --file tests\/smoke\.act test_smoke --exact/);
  assert.match(outcome.message || '', /\/workspace\/examples\/hierarchical_modules/);
  assert.match(outcome.message || '', /running 0 tests \(15 filtered\)/);
});

test('marks selected test passed only when CLI output contains a matching ok line for that test', () => {
  const cliOutput = [
    'running 1 test (0 filtered)',
    'test tests::test_smoke ... ok (10 ms, exit code 0)',
    'test result: ok. 1 passed; 0 failed; finished in 24 ms',
  ].join('\n');
  const parsed = parseActusTestOutput(cliOutput);
  const outcome = classifyTestOutcome(
    parsed,
    { relFilePath: 'tests/smoke.act', testName: 'test_smoke' },
    {
      command: 'actus',
      args: ['test', '--file', 'tests/smoke.act', 'test_smoke', '--exact'],
      cwd: '/workspace/examples/hierarchical_modules',
      exitCode: 0,
      output: cliOutput,
    },
  );
  assert.equal(outcome.status, 'passed');
  assert.equal(outcome.durationMs, 10);
});

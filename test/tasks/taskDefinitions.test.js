const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');

const {
  ACTUS_TASK_TYPE,
  buildActusTaskArgs,
  DEFAULT_ACTUS_TASKS,
  isSupportedActusTaskCommand,
} = require('../../out/tasks/taskDefinitions.js');

test('builds deterministic CLI arguments for Actus tasks with strict, format, and extra args', () => {
  assert.deepEqual(
    buildActusTaskArgs({
      type: ACTUS_TASK_TYPE,
      command: 'check',
      strict: true,
      format: 'json',
      args: ['src/main.act'],
    }),
    ['check', '--strict', '--format', 'json', 'src/main.act'],
  );
  assert.deepEqual(
    buildActusTaskArgs({ type: ACTUS_TASK_TYPE, command: 'test' }),
    ['test'],
  );
  assert.deepEqual(
    buildActusTaskArgs({ type: ACTUS_TASK_TYPE, command: 'build' }, 'release'),
    ['build', '--profile', 'release'],
  );
  assert.deepEqual(
    buildActusTaskArgs({ type: ACTUS_TASK_TYPE, command: 'check' }, 'release'),
    ['check'],
  );
  assert.equal(isSupportedActusTaskCommand('conformance'), true);
  assert.equal(isSupportedActusTaskCommand('unknown'), false);
  assert.ok(DEFAULT_ACTUS_TASKS.some(task => task.definition.command === 'build' && task.group === 'build'));
  assert.ok(DEFAULT_ACTUS_TASKS.some(task => task.definition.command === 'test' && task.group === 'test'));
});

test('$actus problem matcher parses Actus compiler error and warning lines', () => {
  const pkgPath = path.resolve(__dirname, '..', '..', 'package.json');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const matcher = pkg.contributes.problemMatchers.find(entry => entry.name === 'actus');
  assert.ok(matcher, 'expected $actus problem matcher in package.json');

  const regex = new RegExp(matcher.pattern.regexp);
  const errorMatch = regex.exec('src/main.act: error[E1140] at 12:5: use after dat move');
  assert.ok(errorMatch);
  assert.equal(errorMatch[matcher.pattern.file], 'src/main.act');
  assert.equal(errorMatch[matcher.pattern.severity], 'error');
  assert.equal(errorMatch[matcher.pattern.code], 'E1140');
  assert.equal(errorMatch[matcher.pattern.line], '12');
  assert.equal(errorMatch[matcher.pattern.column], '5');
  assert.equal(errorMatch[matcher.pattern.message], 'use after dat move');

  const warnMatch = regex.exec('src/lib.act: warning[E1840] at 3:1: missing docstring');
  assert.ok(warnMatch);
  assert.equal(warnMatch[matcher.pattern.severity], 'warning');

  const testPrefixedMatch = regex.exec('error: ./tests/x.act: error[E1069] at 3:31: invalid test return type');
  assert.ok(testPrefixedMatch, 'expected $actus problem matcher to parse actus test prefixed error line');
  assert.equal(testPrefixedMatch[matcher.pattern.file], 'tests/x.act');
  assert.equal(testPrefixedMatch[matcher.pattern.severity], 'error');
  assert.equal(testPrefixedMatch[matcher.pattern.code], 'E1069');
  assert.equal(testPrefixedMatch[matcher.pattern.line], '3');
  assert.equal(testPrefixedMatch[matcher.pattern.column], '31');
  assert.equal(testPrefixedMatch[matcher.pattern.message], 'invalid test return type');
});

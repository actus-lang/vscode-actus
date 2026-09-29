const assert = require('node:assert/strict');
const test = require('node:test');

const { SerialOperationQueue } = require('../out/lifecycleQueue.js');

test('serializes lifecycle operations in enqueue order', async () => {
  const queue = new SerialOperationQueue();
  const events = [];
  let releaseFirst;
  const firstRelease = new Promise(resolve => {
    releaseFirst = resolve;
  });

  const first = queue.enqueue(async () => {
    events.push('first:start');
    await firstRelease;
    events.push('first:end');
  });
  const second = queue.enqueue(async () => {
    events.push('second:start');
    events.push('second:end');
  });

  await Promise.resolve();
  assert.deepEqual(events, ['first:start']);
  releaseFirst();
  await Promise.all([first, second]);
  assert.deepEqual(events, ['first:start', 'first:end', 'second:start', 'second:end']);
});

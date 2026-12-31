import assert from 'node:assert/strict';
import { test } from 'node:test';

import { KeyQueue } from '../public/game/keyQueue.js';

test('gives keys in the order they were pressed', async () => {
  const queue = new KeyQueue();
  queue.press('A');
  queue.press('B');

  assert.equal(await queue.waitForKey(), 'A');
  assert.equal(await queue.waitForKey(), 'B');
});

test('waits for a key that is not pressed yet', async () => {
  const queue = new KeyQueue();
  const key = queue.waitForKey();
  queue.press('A');

  assert.equal(await key, 'A');
});

test('a pause ends by itself', async () => {
  await new KeyQueue().pause(1);
});

test('a pause ignores earlier keys, and a new key ends it', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const queue = new KeyQueue();
  let isOver = false;

  queue.press('A');
  const pause = queue.pause(1000).then(() => {
    isOver = true;
  });
  await Promise.resolve();
  assert.equal(isOver, false);

  queue.press('B');
  await pause;
  assert.equal(isOver, true);
});

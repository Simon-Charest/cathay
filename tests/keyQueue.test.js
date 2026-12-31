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

test('forgets the keys pressed before clear', async () => {
  const queue = new KeyQueue();
  queue.press('A');
  queue.clear();
  queue.press('B');

  assert.equal(await queue.waitForKey(), 'B');
});

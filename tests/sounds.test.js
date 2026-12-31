// Checks the sound data only: nothing is played.

import assert from 'node:assert/strict';
import { test } from 'node:test';

import { Sound, createFightSound } from '../public/game/sounds.js';

function checkSound(steps) {
  assert.ok(steps.length > 0);

  for (const { length, tones = [], noise } of steps) {
    assert.ok(length > 0);
    assert.ok(tones.length <= 3);

    for (const { frequency, volume } of tones) {
      assert.ok(frequency >= 110 && frequency <= 44733);
      assert.ok(volume >= 0 && volume <= 30);
    }

    if (noise) {
      assert.ok(Number.isInteger(noise.type));
      assert.ok(noise.type >= -8 && noise.type <= -1);
      assert.ok(noise.volume >= 0 && noise.volume <= 30);
    }
  }
}

for (const [name, steps] of Object.entries(Sound)) {
  test(`${name} only uses values the TI-99/4A accepts`, () => {
    checkSound(steps);
  });
}

test('a fight lasts longer against more outlaws', () => {
  for (const random of [0, 0.5, 0.999]) {
    checkSound(createFightSound(5, () => random));
  }

  assert.equal(createFightSound(5, Math.random).length, 25);
  assert.equal(createFightSound(20, Math.random).length, 70);
});

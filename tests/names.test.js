import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NAMES, parseNames } from '../public/game/names.js';

test('keeps names as they are written, without spaces around them', () => {
  assert.equal(parseNames({ ...NAMES, hero: ' Zhu Xi ' }).hero, 'Zhu Xi');
});

const mistakes = [
  ['a missing hero', { hero: undefined }, /"hero"/],
  ['an empty name', { priests: [...NAMES.priests, ''] }, /"priests"/],
  ['a repeated name', { mystics: ['Li', 'LI'] }, /"mystics" has the same/],
  ['too few priests', { priests: ['A', 'B'] }, /"priests" needs at least/],
  ['too few masters', { masters: ['A'] }, /"masters" needs at least/],
  ['no dungeon', { dungeons: [] }, /"dungeons" needs at least/],
  ['a name instead of a list', { temples: 'A' }, /"temples" must be a list/],
  [
    'too many places',
    { mystics: Array.from({ length: 50 }, (_, index) => `M${index}`) },
    /fit on the map/,
  ],
];

for (const [mistake, change, message] of mistakes) {
  test(`refuses ${mistake}`, () => {
    assert.throws(() => parseNames({ ...NAMES, ...change }), message);
  });
}

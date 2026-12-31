import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NAMES, parseNames, splitNames } from '../public/game/names.js';

const findNames = (message) => (
  splitNames(message).filter(({ isName }) => isName).map(({ text }) => text)
);

const examples = [
  [`HONOURABLE ${NAMES.hero}`, [`HONOURABLE ${NAMES.hero}`]],
  [`TO RESCUE PRINCESS ${NAMES.princess}`, ['PRINCESS', NAMES.princess]],
  ...NAMES.temples.map((name) => [`THIS IS THE ${name} TEMPLE`, [`${name} TEMPLE`]]),
  ...NAMES.masters.map((name) => [`MASTER ${name}`, [`MASTER ${name}`]]),
  ...NAMES.priests.map((name) => [`PRIEST ${name}`, [`PRIEST ${name}`]]),
  ...NAMES.mystics.map((name) => [`${name} THE MYSTIC`, [`${name} THE MYSTIC`]]),
  ...NAMES.dungeons.map((name) => [`${name} DUNGEON`, [`${name} DUNGEON`]]),
  ['THE MYSTIC HAS CAST A SPELL', []],
  ['SORRY NO PRIESTS OR MASTERS', []],
  ['', []],
];

for (const [message, names] of examples) {
  test(`finds the names in "${message}"`, () => {
    const parts = splitNames(message);

    assert.deepEqual(findNames(message), names);
    assert.equal(parts.map(({ text }) => text).join(''), message);
  });
}

test('accepts names in lower case', () => {
  assert.equal(parseNames({ ...NAMES, hero: ' Zhu Xi ' }).hero, 'ZHU XI');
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

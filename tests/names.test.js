import assert from 'node:assert/strict';
import { test } from 'node:test';

import { NAMES, parseNames, splitNames } from '../public/game/names.js';

const findNames = (message) => (
  splitNames(message).filter(({ isName }) => isName).map(({ text }) => text)
);

const examples = [
  [`Honourable ${NAMES.hero}`, [`Honourable ${NAMES.hero}`]],
  [`to rescue Princess ${NAMES.princess}`, ['Princess', NAMES.princess]],
  ...NAMES.temples.map((name) => [`This is the ${name} Temple`, [`${name} Temple`]]),
  ...NAMES.masters.map((name) => [`Master ${name}`, [`Master ${name}`]]),
  ...NAMES.priests.map((name) => [`Priest ${name}`, [`Priest ${name}`]]),
  ...NAMES.mystics.map((name) => [`${name} the Mystic`, [`${name} the Mystic`]]),
  ...NAMES.dungeons.map((name) => [`${name} Dungeon`, [`${name} Dungeon`]]),
  ['The Mystic has cast a spell.', ['Mystic']],
  ['Sorry, no priests or masters', []],
  ['', []],
];

for (const [message, names] of examples) {
  test(`finds the names in "${message}"`, () => {
    const parts = splitNames(message);

    assert.deepEqual(findNames(message), names);
    assert.equal(parts.map(({ text }) => text).join(''), message);
  });
}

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

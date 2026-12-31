import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';

import { NAMES } from '../public/game/names.js';
import {
  LANGUAGES,
  STRINGS,
  createLines,
  findKey,
  findLanguage,
  getChoiceKey,
  setLanguage,
  splitNames,
} from '../public/game/language.js';
import { createGame } from './helpers.js';

// The longest line that fits on a small phone.
const MAX_LINE_LENGTH = 43;

const showLines = (...message) => createLines(...message).map((line) => line());

/** Lists every text of a language, as ['messages.temple.0', 'This is...']. */
function listTexts(texts, path = '') {
  return Object.entries(texts).flatMap(([key, value]) => (
    typeof value === 'string'
      ? [[`${path}${key}`, value]]
      : listTexts(value, `${path}${key}.`)
  ));
}

const findPlaceholders = (texts) => (
  [...texts.join(' ').matchAll(/\{(\w+)/g)].map(([, name]) => name).sort()
);

afterEach(() => setLanguage('en'));

for (const language of LANGUAGES) {
  describe(`data/strings.json in "${language}"`, () => {
    const texts = STRINGS[language];
    const { choices, messages, screen } = texts;

    test('has the same texts as in English, and none is empty', () => {
      const getPaths = (strings) => listTexts(strings).map(([path]) => path);

      assert.deepEqual(getPaths(texts), getPaths(STRINGS.en));
      assert.ok(listTexts(texts).every(([, text]) => text.trim() !== ''));
    });

    test('uses the same values as in English', () => {
      for (const [name, lines] of Object.entries(messages)) {
        assert.deepEqual(
          findPlaceholders(lines),
          findPlaceholders(STRINGS.en.messages[name]),
          name,
        );
      }
    });

    test('has stars on both sides of the names', () => {
      for (const line of Object.values(messages).flat()) {
        assert.equal(line.split('*').length % 2, 1, line);
      }
    });

    test('fits on a phone, even with the longest names', () => {
      setLanguage(language);
      const findLongest = (words) => (
        words.reduce((longest, word) => (word.length > longest.length ? word : longest))
      );
      const longestPlace = findLongest([
        ...NAMES.temples, ...NAMES.mystics, ...NAMES.dungeons,
      ]);
      const values = {
        hero: NAMES.hero,
        princess: NAMES.princess,
        direction: findLongest(Object.values(texts.directions)),
        yes: choices.yes,
        no: choices.no,
        count: 20,
        days: 128,
        column: 13,
        row: 8,
      };

      for (const name of Object.keys(messages)) {
        const isAboutHelper = /^(priest|master)/.test(name);
        const helpers = name.startsWith('priest') ? NAMES.priests : NAMES.masters;
        const longestName = isAboutHelper ? findLongest(helpers) : longestPlace;

        for (const line of showLines(name, { ...values, name: longestName })) {
          const text = line.replaceAll('*', '');
          assert.ok(text.length <= MAX_LINE_LENGTH, `${text.length}: ${text}`);
          assert.doesNotMatch(text, /[{}]|undefined/);
        }
      }
    });

    test('uses the same keys as in English', () => {
      const english = STRINGS.en;

      for (const name of Object.keys(choices)) {
        assert.equal(findKey(choices[name]), findKey(english.choices[name]), name);
      }

      for (const name of ['soundOn', 'soundOff', 'translate', 'highScoresButton']) {
        assert.equal(findKey(screen[name]), findKey(english.screen[name]), name);
      }
    });

    test('never uses a key for two things', () => {
      const getKeys = (...names) => names.map((name) => findKey(choices[name]));
      const soundKey = findKey(screen.soundOn);
      const alwaysActive = [
        soundKey,
        findKey(screen.translate),
        findKey(screen.highScoresButton),
      ];

      assert.equal(findKey(screen.soundOff), soundKey);

      for (const keys of [
        ['W', 'A', 'S', 'D'],
        getKeys('advice', 'help', 'leave'),
        getKeys('yes', 'no'),
      ]) {
        // Continue is included because it is often pressed just before.
        const all = [...alwaysActive, ...getKeys('continue'), ...keys];
        assert.equal(new Set(all).size, all.length, all.join());
      }
    });
  });
}

test('uses the singular and the plural of each language', () => {
  const getLastLine = (days) => showLines('princessFound', { days, princess: '' })[2];

  assert.equal(getLastLine(1), 'You win with 1 day left!');
  assert.equal(getLastLine(0), 'You win with 0 days left!');
  setLanguage('fr');
  assert.equal(getLastLine(0), 'Victoire! Il restait 0 jour.');
  assert.equal(getLastLine(2), 'Victoire! Il restait 2 jours.');
});

test('finds the language to use', () => {
  assert.equal(findLanguage(['fr-CA']), 'fr');
  assert.equal(findLanguage([null, 'de', 'FR']), 'fr');
  assert.equal(findLanguage([undefined, 'de']), 'en');
});

test('finds the key of a choice', () => {
  assert.equal(getChoiceKey('help'), 'H');
  assert.equal(getChoiceKey('W'), 'W');
});

test('finds the names in a message', () => {
  assert.deepEqual(splitNames('This is the *Yangtze Temple*.'), [
    { text: 'This is the ', isName: false },
    { text: 'Yangtze Temple', isName: true },
    { text: '.', isName: false },
  ]);
  assert.deepEqual(splitNames(''), []);
});

test('shows the current message again in the new language', async () => {
  const { game, terminal } = createGame({ keys: ['L'] });
  const temple = game.map.flat()[0];
  Object.assign(temple, { name: 'Suzhou', wasVisited: true, adviceLeft: 1 });
  const waitForKey = terminal.waitForKey.bind(terminal);

  // The player changes the language while the temple waits for an answer.
  terminal.waitForKey = async (choices) => {
    assert.match(terminal.messages.at(-1), /^This is the Suzhou Temple\./);
    setLanguage('fr');
    terminal.onLanguageChange();
    assert.match(terminal.messages.at(-1), /^Voici le temple Suzhou\.\n\(A\)vis/);
    return waitForKey(choices);
  };

  await game.visitTemple(temple);
});

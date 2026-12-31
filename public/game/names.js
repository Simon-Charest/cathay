/**
 * Reads the names in data/names.json, and finds them in messages.
 *
 * In the original DATA (lines 1410-1430), "SSU@MA,HSIANG@JU" has a comma in the
 * middle of one name, the poet Sima Xiangru. That moved every later name into
 * the wrong place, and the last one, "LOU MING", was never read. names.json has
 * them back in place, in modern spelling (pinyin): HAN FEI is a master again,
 * CH'ANG-AN a temple, HSUN-TZU a mystic, MAO TUN a priest and LOU MING a dungeon.
 * Some are probably typing mistakes: LOU MING for the general Lü Meng, SUN CHIANG
 * for the outlaw Song Jiang (Sung Chiang), LIN CHING for Lin Chong (Lin Ch'ung),
 * from the same novel, and TAI CHING for the philosopher Dai Zhen (Tai Chen).
 * HSUN-TZU (Xunzi) means "Master Xun"; names.json has his real name, Xun Kuang.
 */

import { RULES } from './constants.js';

// More would not leave enough empty squares on the map.
const MAX_PLACE_COUNT = 40;

async function loadNames() {
  // The terminal version and the unit tests read the file from the disk.
  if (import.meta.url.startsWith('file:')) {
    const { readFile } = await import('node:fs/promises');
    const fileUrl = new URL('../../data/names.json', import.meta.url);
    return JSON.parse(await readFile(fileUrl, 'utf8'));
  }

  // On the web site, this file is in /game and the names are in /data.
  const response = await fetch(new URL('../data/names.json', import.meta.url));

  if (!response.ok) {
    throw new Error(`data/names.json: error ${response.status}`);
  }

  return response.json();
}

/** Checks the names, so that a typing mistake cannot break a game later. */
export function parseNames(names) {
  const check = (isValid, problem) => {
    if (!isValid) {
      throw new Error(`data/names.json: ${problem}`);
    }
  };

  const parseName = (name, key) => {
    check(
      typeof name === 'string' && name.trim() !== '',
      `"${key}" has an empty or missing name`,
    );
    return name.trim();
  };

  const parseList = (key, minimumCount) => {
    const list = names[key];
    check(Array.isArray(list), `"${key}" must be a list`);
    check(
      list.length >= minimumCount,
      `"${key}" needs at least ${minimumCount} names`,
    );

    const parsedList = list.map((name) => parseName(name, key));
    check(
      new Set(parsedList.map((name) => name.toLowerCase())).size === list.length,
      `"${key}" has the same name twice`,
    );
    return parsedList;
  };

  const temples = parseList('temples', 1);
  const mystics = parseList('mystics', 0);
  const dungeons = parseList('dungeons', 1);

  check(
    temples.length + mystics.length + dungeons.length <= MAX_PLACE_COUNT,
    `at most ${MAX_PLACE_COUNT} temples, mystics and dungeons fit on the map`,
  );

  return {
    hero: parseName(names.hero, 'hero'),
    princess: parseName(names.princess, 'princess'),
    temples,
    // Every temple must have enough helpers to offer, and there must be enough
    // of them to open a dungeon.
    priests: parseList('priests', Math.max(
      temples.length * RULES.PRIESTS_PER_TEMPLE,
      RULES.PRIESTS_TO_OPEN_DUNGEON,
    )),
    masters: parseList('masters', Math.max(
      temples.length * RULES.MASTERS_PER_TEMPLE,
      RULES.MASTERS_TO_OPEN_DUNGEON,
    )),
    mystics,
    dungeons,
  };
}

export const NAMES = parseNames(await loadNames());

// Every title and name that stands out in the messages. The longest come first,
// in case a name is the beginning of another one.
const HIGHLIGHTED_NAMES = [
  `Honourable ${NAMES.hero}`,
  'Princess',
  'Mystic',
  NAMES.princess,
  ...NAMES.temples.map((name) => `${name} Temple`),
  ...NAMES.mystics.map((name) => `${name} the Mystic`),
  ...NAMES.dungeons.map((name) => `${name} Dungeon`),
  ...NAMES.priests.map((name) => `Priest ${name}`),
  ...NAMES.masters.map((name) => `Master ${name}`),
].sort((first, second) => second.length - first.length);

/** Lets a name contain characters that mean something else in a pattern. */
function escapePattern(text) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// The parentheses make split() keep the names in its result.
const NAME_PATTERN = new RegExp(`(${HIGHLIGHTED_NAMES.map(escapePattern).join('|')})`);

/**
 * Cuts a message into parts, to show the names in another colour.
 * Example: "This is the Yangtze Temple" becomes
 *   { text: 'This is the ', isName: false }
 *   { text: 'Yangtze Temple', isName: true }
 */
export function splitNames(message) {
  return message
    .split(NAME_PATTERN)
    .map((text, index) => ({
      text,
      // split() puts the names at the odd positions.
      isName: index % 2 === 1,
    }))
    .filter(({ text }) => text !== '');
}

/**
 * Reads the names in data/names.json.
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
import { loadDataFile } from './dataFile.js';

// More would not leave enough empty squares on the map.
const MAX_PLACE_COUNT = 40;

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

export const NAMES = parseNames(await loadDataFile('names.json'));

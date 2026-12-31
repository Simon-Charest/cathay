import { CellType, HelperStatus } from '../public/game/constants.js';
import { Game } from '../public/game/game.js';

/** Replaces the screen, the keyboard and the sounds. Never waits. */
export class FakeTerminal {
  constructor(keys = []) {
    this.keys = [...keys];
    this.name = 'TESTER';
    this.hasButtons = false;
    this.messages = [];
    this.allowedKeys = [];
    this.titleScreenCount = 0;
    this.pauseCount = 0;
  }

  async waitForKey(allowedKeys) {
    if (this.keys.length === 0) {
      throw new Error('The game asked for more keys than the test provides');
    }

    this.allowedKeys.push(allowedKeys);
    return this.keys.shift();
  }

  async readName() {
    return this.name;
  }

  drawGame({ messageLines }) {
    // The stars around the names are not shown.
    this.messages.push(messageLines.join('\n').replaceAll('*', '').trim());
  }

  hasShown(text) {
    return this.messages.some((message) => message.includes(text));
  }

  async showTitleScreen() {
    this.titleScreenCount += 1;
  }

  async pause() {
    this.pauseCount += 1;
  }

  drawHighScores() {}

  playSounds() {}

  stopSounds() {}
}

/** Keeps high scores in memory. */
export class FakeHighScoreStore {
  constructor(entries = []) {
    this.entries = entries;
  }

  async load() {
    return this.entries;
  }

  async add(entry) {
    this.entries = [...this.entries, entry];
    return this.entries;
  }
}

/**
 * Creates a game on an empty map, with the player at row 4, column 5.
 * The game always draws the same "random" number.
 */
export function createGame({ keys = [], random = 0.5, store } = {}) {
  const terminal = new FakeTerminal(keys);
  const highScoreStore = store ?? new FakeHighScoreStore();
  const game = new Game(terminal, highScoreStore, () => random);

  game.movePlayerTo({ row: 4, column: 5 });
  return { game, terminal };
}

/** Puts something on the square east of the player, and returns the square. */
export function placeEast(game, contents) {
  return Object.assign(game.map[4][6], contents);
}

export function createTemple() {
  return {
    type: CellType.TEMPLE,
    name: 'Yangtze',
    priestsLeft: 3,
    mastersLeft: 1,
    adviceLeft: 1,
  };
}

/** Makes the first priests and masters travel with the player. */
export function addHelpers(game, priestCount, masterCount) {
  const travellers = [
    ...game.priests.slice(0, priestCount),
    ...game.masters.slice(0, masterCount),
  ];

  for (const helper of travellers) {
    helper.status = HelperStatus.TRAVELLING;
  }
}

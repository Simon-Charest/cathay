import assert from 'node:assert/strict';
import { describe, test } from 'node:test';

import { CellType, HelperStatus } from '../public/game/constants.js';
import { NAMES } from '../public/game/names.js';
import {
  FakeHighScoreStore,
  addHelpers,
  createGame,
  createTemple,
  placeEast,
} from './helpers.js';

describe('new game', () => {
  test('places everything on the map', () => {
    const { game } = createGame();
    game.placeEverythingOnMap();

    assert.equal(game.findCells(CellType.TEMPLE).length, NAMES.temples.length);
    assert.equal(game.findCells(CellType.MYSTIC).length, NAMES.mystics.length);
    assert.equal(game.findCells(CellType.OUTLAWS).length, 25);
    assert.equal(game.findCells(CellType.DUNGEON).length, NAMES.dungeons.length);

    // The map has 8 x 13 squares.
    const placeCount =
      NAMES.temples.length + NAMES.mystics.length + NAMES.dungeons.length;
    assert.equal(
      game.findCells(CellType.EMPTY).length,
      8 * 13 - 25 - placeCount,
    );
  });

  test('puts the princess in exactly one dungeon', () => {
    const { game } = createGame();
    game.placeEverythingOnMap();

    const dungeons = game.findCells(CellType.DUNGEON);
    assert.equal(dungeons.filter((dungeon) => dungeon.holdsPrincess).length, 1);
  });

  test('makes every helper available again', () => {
    const { game } = createGame();
    addHelpers(game, 3, 2);
    game.resetGame();

    const helpers = [...game.priests, ...game.masters];
    assert.ok(helpers.every(({ status }) => status === HelperStatus.AVAILABLE));
  });

  test('explains the goal', async () => {
    const { game, screen } = createGame();
    await game.showIntroduction();

    assert.ok(screen.hasShown([
      `Honourable ${NAMES.hero},`,
      'You have 128 days',
      `to rescue Princess ${NAMES.princess}`,
      'from the outlaws.',
    ].join('\n')));
  });
});

describe('moving and looking', () => {
  const moves = [
    { key: 'W', arrow: 'UP', row: 3, column: 5 },
    { key: 'A', arrow: 'LEFT', row: 4, column: 4 },
    { key: 'S', arrow: 'DOWN', row: 5, column: 5 },
    { key: 'D', arrow: 'RIGHT', row: 4, column: 6 },
  ];

  for (const { key, arrow, row, column } of moves) {
    test(`${key} moves the player and costs a day`, async () => {
      const { game } = createGame({ keys: [key] });
      const daysBefore = game.days;
      await game.takeTurn();

      assert.deepEqual(game.player, { row, column });
      assert.equal(game.days, daysBefore - 1);
      assert.equal(game.score, 6);
    });

    test(`${arrow} looks without moving and costs a day`, async () => {
      const { game } = createGame({ keys: [arrow] });
      const daysBefore = game.days;
      await game.takeTurn();

      assert.ok(game.map[row][column].isRevealed);
      assert.deepEqual(game.player, { row: 4, column: 5 });
      assert.equal(game.days, daysBefore - 1);
      assert.equal(game.score, 0);
    });
  }

  test('ignores other keys', async () => {
    const { game } = createGame({ keys: ['N', 'E', '1', 'L', 'W'] });
    await game.takeTurn();

    assert.deepEqual(game.player, { row: 3, column: 5 });
  });

  test('the Great Wall stops the player for free', async () => {
    const { game, screen } = createGame({ keys: ['W'] });
    game.movePlayerTo({ row: 0, column: 0 });
    const daysBefore = game.days;
    await game.takeTurn();

    assert.deepEqual(game.player, { row: 0, column: 0 });
    assert.equal(game.days, daysBefore);
    assert.ok(screen.hasShown('the Great Wall'));
  });

  test('looking gives the name of a temple', async () => {
    const { game, screen } = createGame({ keys: ['RIGHT'] });
    placeEast(game, createTemple());
    await game.takeTurn();

    assert.ok(screen.hasShown('To the east\nthere is the Yangtze Temple.'));
  });

  test('looking says what is there', async () => {
    const { game, screen } = createGame({ keys: ['RIGHT'] });
    const cell = placeEast(game, { type: CellType.OUTLAWS, outlawCount: 12 });
    const daysBefore = game.days;
    await game.takeTurn();

    assert.ok(cell.isRevealed);
    assert.deepEqual(game.player, { row: 4, column: 5 });
    assert.equal(game.days, daysBefore - 1);
    assert.ok(screen.hasShown('To the east\nthere is a band of 12 outlaws.'));
  });
});

describe('temples', () => {
  test('offers advice, help, then leave', async () => {
    const { game, screen } = createGame({ keys: ['L'] });
    await game.visitTemple(placeEast(game, createTemple()));

    assert.deepEqual(screen.allowedKeys, [['advice', 'help', 'leave']]);
    assert.equal(game.days, 128);
    assert.equal(game.score, 300);
  });

  test('give points for the first visit only', async () => {
    const { game } = createGame({ keys: ['L', 'L', 'L'] });
    const temple = placeEast(game, createTemple());
    await game.visitTemple(temple);
    await game.visitTemple(temple);
    await game.visitTemple(temple);

    assert.equal(game.score, 300);
  });

  test('the left arrow does not ask for advice', async () => {
    const { game } = createGame({ keys: ['LEFT', 'L'] });
    const temple = placeEast(game, createTemple());
    await game.visitTemple(temple);

    assert.equal(temple.adviceLeft, 1);
  });

  test('gives three priests and one master, then nobody', async () => {
    const { game, screen } = createGame({ keys: ['H', 'H', 'H', 'H', 'H', 'L'] });
    await game.visitTemple(placeEast(game, createTemple()));

    assert.equal(game.countPriests(), 3);
    assert.equal(game.countMasters(), 1);
    assert.equal(game.score, 300 + 3 * 75 + 125);
    assert.ok(screen.hasShown('Sorry, no priests or masters'));
  });

  test('advice reveals a hidden place, once', async () => {
    const { game, screen } = createGame({ keys: ['A', 'A', 'L'] });
    const temple = placeEast(game, createTemple());
    const mystic = game.map[0][0];
    Object.assign(mystic, { type: CellType.MYSTIC, name: 'Sima Xiangru' });
    await game.visitTemple(temple);

    assert.ok(mystic.isRevealed);
    assert.ok(screen.hasShown('at map reference (1, 1).'));
    assert.ok(screen.hasShown('inner self for direction'));
  });

  test('advice does not freeze when everything is known', async () => {
    const { game, screen } = createGame({ keys: ['A', 'L'] });
    await game.visitTemple(placeEast(game, createTemple()));

    assert.ok(screen.hasShown('inner self for direction'));
  });
});

describe('outlaws', () => {
  test('kill a player without enough helpers', async () => {
    const { game, screen } = createGame({ keys: ['D'] });
    const cell = placeEast(game, { type: CellType.OUTLAWS, outlawCount: 5 });
    addHelpers(game, 1, 0);
    await game.takeTurn();

    assert.ok(game.isGameOver);
    assert.equal(cell.type, CellType.GRAVE);
    assert.ok(screen.hasShown('You have been killed'));
  });

  test('are beaten without losses by many helpers', async () => {
    const { game } = createGame({ keys: ['D'] });
    const cell = placeEast(game, { type: CellType.OUTLAWS, outlawCount: 6 });
    const daysBefore = game.days;
    addHelpers(game, 3, 0);
    await game.takeTurn();

    assert.equal(cell.type, CellType.EMPTY);
    assert.equal(game.countPriests(), 3);
    assert.equal(game.score, 6 * 20 + 6);
    // One day to move, one to fight, and two more drawn at random.
    assert.equal(game.days, daysBefore - 4);
  });

  test('kill some priests in an even fight', async () => {
    const { game, screen } = createGame({ keys: ['D'] });
    placeEast(game, { type: CellType.OUTLAWS, outlawCount: 12 });
    addHelpers(game, 3, 1);
    await game.takeTurn();

    assert.equal(game.countPriests(), 1);
    assert.equal(game.countMasters(), 1);
    assert.equal(game.score, 12 * 20 - 2 * 96 - 175 + 6);

    const deaths = screen.messages.filter((message) => message.includes('dies'));
    assert.equal(deaths.length, 2);
    assert.ok(deaths.every((message) => (
      /^All .+\nGood .+\n\d days to defeat them\.\nPriest .+ dies .+\.$/.test(message)
    )));
  });

  test('can kill every helper while the player escapes', async () => {
    const { game } = createGame({ keys: ['D'], random: 0.95 });
    const cell = placeEast(game, { type: CellType.OUTLAWS, outlawCount: 6 });
    game.map[3][6].isRevealed = true;
    addHelpers(game, 5, 2);
    await game.takeTurn();

    assert.equal(game.countHelpers(), 0);
    assert.equal(cell.type, CellType.OUTLAWS);
    assert.deepEqual(game.player, { row: 3, column: 6 });
    assert.equal(game.isGameOver, false);
  });
});

describe('mystics', () => {
  const mystic = { type: CellType.MYSTIC, name: 'Sima Xiangru' };

  test('are defeated by three priests and a master', async () => {
    const { game } = createGame({ keys: ['D'] });
    const cell = placeEast(game, mystic);
    addHelpers(game, 3, 1);
    await game.takeTurn();

    assert.equal(cell.type, CellType.EMPTY);
    assert.equal(game.score, 175 + 6);
  });

  test('may send the player somewhere else', async () => {
    const { game } = createGame({ keys: ['D'], random: 0 });
    placeEast(game, mystic);
    await game.takeTurn();

    assert.deepEqual(game.player, { row: 0, column: 0 });
    assert.equal(game.isGameOver, false);
  });

  test('may kill the player', async () => {
    const { game, screen } = createGame({ keys: ['D'], random: 0.5 });
    placeEast(game, mystic);
    await game.takeTurn();

    assert.ok(game.isGameOver);
    assert.ok(screen.hasShown('The Mystic has made you\nkill yourself'));
  });
});

describe('dungeons', () => {
  const createDungeon = (holdsPrincess) => ({
    type: CellType.DUNGEON,
    name: 'Song Jiang',
    holdsPrincess,
    wasVisited: false,
  });

  test('stay closed without enough helpers', async () => {
    const { game, screen } = createGame({ keys: ['D'] });
    placeEast(game, createDungeon(true));
    addHelpers(game, 4, 2);
    await game.takeTurn();

    assert.equal(game.isGameOver, false);
    assert.ok(screen.hasShown("You don't have enough priests"));
  });

  test('opening the right one wins the game', async () => {
    const { game, screen } = createGame({ keys: ['D', 'Y'] });
    placeEast(game, createDungeon(true));
    addHelpers(game, 5, 2);
    await game.takeTurn();

    assert.ok(game.isGameOver);
    assert.equal(game.score, 300 + 128 * 70 + 1000);
    assert.ok(screen.hasShown([
      `You have found ${NAMES.princess}`,
      'and helped her to get free.',
      'You win with 128 days left!',
    ].join('\n')));
  });

  test('says "1 day" and not "1 days"', async () => {
    const { game, screen } = createGame();
    game.days = 1;
    await game.winGame();

    assert.ok(screen.hasShown('You win with 1 day left!'));
  });

  test('opening the wrong one costs days', async () => {
    const { game } = createGame({ keys: ['D', 'Y'] });
    placeEast(game, createDungeon(false));
    addHelpers(game, 5, 2);
    await game.takeTurn();

    assert.equal(game.isGameOver, false);
    assert.equal(game.days, 128 - 3);
  });

  test('answering no changes nothing', async () => {
    const { game } = createGame({ keys: ['D', 'N'] });
    placeEast(game, createDungeon(true));
    addHelpers(game, 5, 2);
    await game.takeTurn();

    assert.equal(game.isGameOver, false);
    assert.equal(game.days, 128);
  });
});

describe('end of the game', () => {
  test('comes when time runs out', async () => {
    const { game, screen } = createGame();
    game.days = 0;
    await game.takeTurn();

    assert.ok(game.isGameOver);
    assert.ok(screen.hasShown('Sorry, time ran out'));
  });

  test('comes when too few helpers are still alive', async () => {
    const { game, screen } = createGame();
    game.masters.slice(0, 4).forEach((master) => {
      master.status = HelperStatus.DEAD;
    });
    await game.takeTurn();

    assert.ok(game.isGameOver);
    assert.ok(screen.hasShown('There are not enough helpers'));
  });

  test('saves a high score', async () => {
    const store = new FakeHighScoreStore();
    const { game } = createGame({ store });
    game.score = 500;
    await game.finishGame();

    assert.deepEqual(store.entries, [
      { name: 'TESTER', score: 500, hasWon: false },
    ]);
  });

  test('remembers that the princess was rescued', async () => {
    const store = new FakeHighScoreStore();
    const { game } = createGame({ store });
    await game.winGame();
    await game.finishGame();

    assert.equal(store.entries[0].hasWon, true);
  });

  test('keeps the score in memory when it cannot be saved', async () => {
    const store = new FakeHighScoreStore();
    store.add = async () => {
      throw new Error('disk full');
    };
    const { game, screen } = createGame({ store });
    game.score = 500;
    await game.finishGame();

    assert.deepEqual(game.highScores, [
      { name: 'TESTER', score: 500, hasWon: false },
    ]);
    assert.ok(screen.hasShown('could not be saved'));
  });

  test('leaves the map on screen when there is no name to enter', async () => {
    const best = { name: 'ANN', score: 99999, hasWon: true };
    const store = new FakeHighScoreStore(Array(20).fill(best));
    const { game, screen } = createGame({ store });
    game.score = 500;
    await game.finishGame();

    assert.equal(screen.pauseCount, 1);
    assert.equal(store.entries.length, 20);
  });

  test('entering a name leaves nothing more to continue', async () => {
    const { game, screen } = createGame();
    game.score = 500;
    await game.finishGame();

    assert.equal(screen.pauseCount, 0);
  });

  test('every game starts from the title screen', async () => {
    const { game, screen } = createGame();
    let gameCount = 0;
    game.playOneGame = async () => {
      gameCount += 1;
      assert.equal(screen.titleScreenCount, gameCount);

      if (gameCount === 2) {
        throw new Error('stop');
      }
    };

    await assert.rejects(game.run(), /stop/);
  });

  test('the name question disappears once answered', async () => {
    const { game, screen } = createGame();
    game.score = 500;
    await game.finishGame();

    assert.ok(screen.hasShown('Please enter your name'));
    assert.equal(screen.messages.at(-1), '');
  });
});

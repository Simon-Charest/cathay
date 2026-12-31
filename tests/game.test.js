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

  test('shows the keys only when there are no buttons', async () => {
    const { game, terminal } = createGame();
    await game.showIntroduction();
    assert.ok(terminal.hasShown('KEYS ACTIVE'));

    const other = createGame();
    other.terminal.hasButtons = true;
    await other.game.showIntroduction();
    assert.ok(other.terminal.hasShown('YOU HAVE 128 DAYS'));
    assert.ok(!other.terminal.hasShown('KEYS ACTIVE'));
  });
});

describe('moving and looking', () => {
  const moves = [
    { keys: ['W', 'UP'], row: 3, column: 5 },
    { keys: ['A', 'LEFT'], row: 4, column: 4 },
    { keys: ['S', 'DOWN'], row: 5, column: 5 },
    { keys: ['D', 'RIGHT'], row: 4, column: 6 },
  ];

  for (const { keys, row, column } of moves) {
    for (const key of keys) {
      test(`${key} moves the player and costs a day`, async () => {
        const { game } = createGame({ keys: [key] });
        const daysBefore = game.days;
        await game.takeTurn();

        assert.deepEqual(game.player, { row, column });
        assert.equal(game.days, daysBefore - 1);
        assert.equal(game.score, 6);
      });
    }
  }

  test('ignores other keys', async () => {
    const { game } = createGame({ keys: ['N', 'E', '1', 'W'] });
    await game.takeTurn();

    assert.deepEqual(game.player, { row: 3, column: 5 });
  });

  test('the Great Wall stops the player for free', async () => {
    const { game, terminal } = createGame({ keys: ['W'] });
    game.movePlayerTo({ row: 0, column: 0 });
    const daysBefore = game.days;
    await game.takeTurn();

    assert.deepEqual(game.player, { row: 0, column: 0 });
    assert.equal(game.days, daysBefore);
    assert.ok(terminal.hasShown('THE GREAT WALL'));
  });

  test('looking reveals a square without moving', async () => {
    const { game, terminal } = createGame({ keys: ['L', 'D'] });
    const cell = placeEast(game, { type: CellType.OUTLAWS, outlawCount: 12 });
    const daysBefore = game.days;
    await game.takeTurn();

    assert.ok(cell.isRevealed);
    assert.deepEqual(game.player, { row: 4, column: 5 });
    assert.equal(game.days, daysBefore - 1);
    assert.ok(terminal.hasShown('A BAND OF 12 OUTLAWS'));
  });
});

describe('temples', () => {
  test('offers advice, help, then leave', async () => {
    const { game, terminal } = createGame({ keys: ['L'] });
    await game.visitTemple(placeEast(game, createTemple()));

    assert.deepEqual(terminal.allowedKeys, [['A', 'H', 'L']]);
    assert.ok(terminal.hasShown('(A)DVICE\n(H)ELP\n(L)EAVE'));
    assert.equal(game.days, 128);
    assert.equal(game.score, 300);
  });

  test('does not list the choices when there are buttons', async () => {
    const { game, terminal } = createGame({ keys: ['L'] });
    terminal.hasButtons = true;
    await game.visitTemple(placeEast(game, createTemple()));

    assert.ok(terminal.hasShown('THIS IS THE YANGTZE TEMPLE'));
    assert.ok(!terminal.hasShown('(A)DVICE'));
  });

  test('the left arrow does not ask for advice', async () => {
    const { game } = createGame({ keys: ['LEFT', 'L'] });
    const temple = placeEast(game, createTemple());
    await game.visitTemple(temple);

    assert.equal(temple.adviceLeft, 1);
  });

  test('gives three priests and one master, then nobody', async () => {
    const { game, terminal } = createGame({ keys: ['H', 'H', 'H', 'H', 'H', 'L'] });
    await game.visitTemple(placeEast(game, createTemple()));

    assert.equal(game.countPriests(), 3);
    assert.equal(game.countMasters(), 1);
    assert.equal(game.score, 300 + 3 * 75 + 125);
    assert.ok(terminal.hasShown('SORRY NO PRIESTS OR MASTERS'));
  });

  test('advice reveals a hidden place, once', async () => {
    const { game, terminal } = createGame({ keys: ['A', 'A', 'L'] });
    const temple = placeEast(game, createTemple());
    const mystic = game.map[0][0];
    Object.assign(mystic, { type: CellType.MYSTIC, name: 'SSU-MA' });
    await game.visitTemple(temple);

    assert.ok(mystic.isRevealed);
    assert.ok(terminal.hasShown('AT MAP REF 1 1'));
    assert.ok(terminal.hasShown('INNER SELF FOR DIRECTION'));
  });

  test('advice does not freeze when everything is known', async () => {
    const { game, terminal } = createGame({ keys: ['A', 'L'] });
    await game.visitTemple(placeEast(game, createTemple()));

    assert.ok(terminal.hasShown('INNER SELF FOR DIRECTION'));
  });
});

describe('outlaws', () => {
  test('kill a player without enough helpers', async () => {
    const { game, terminal } = createGame({ keys: ['D'] });
    const cell = placeEast(game, { type: CellType.OUTLAWS, outlawCount: 5 });
    addHelpers(game, 1, 0);
    await game.takeTurn();

    assert.ok(game.isGameOver);
    assert.equal(cell.type, CellType.GRAVE);
    assert.ok(terminal.hasShown('YOU HAVE BEEN KILLED'));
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
    const { game } = createGame({ keys: ['D'] });
    placeEast(game, { type: CellType.OUTLAWS, outlawCount: 12 });
    addHelpers(game, 3, 1);
    await game.takeTurn();

    assert.equal(game.countPriests(), 1);
    assert.equal(game.countMasters(), 1);
    assert.equal(game.score, 12 * 20 - 2 * 96 - 175 + 6);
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
  const mystic = { type: CellType.MYSTIC, name: 'SSU-MA' };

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
    const { game, terminal } = createGame({ keys: ['D'], random: 0.5 });
    placeEast(game, mystic);
    await game.takeTurn();

    assert.ok(game.isGameOver);
    assert.ok(terminal.hasShown('THE MYSTIC HAS MADE YOU\nKILL YOURSELF'));
  });
});

describe('dungeons', () => {
  const createDungeon = (holdsPrincess) => ({
    type: CellType.DUNGEON,
    name: 'MAO TUN',
    holdsPrincess,
    wasVisited: false,
  });

  test('stay closed without enough helpers', async () => {
    const { game, terminal } = createGame({ keys: ['D'] });
    placeEast(game, createDungeon(true));
    addHelpers(game, 4, 2);
    await game.takeTurn();

    assert.equal(game.isGameOver, false);
    assert.ok(terminal.hasShown('BUT DONT HAVE ENOUGH PRIESTS'));
  });

  test('opening the right one wins the game', async () => {
    const { game, terminal } = createGame({ keys: ['D', 'Y'] });
    placeEast(game, createDungeon(true));
    addHelpers(game, 5, 2);
    await game.takeTurn();

    assert.ok(game.isGameOver);
    assert.equal(game.score, 300 + 128 * 70 + 1000);
    assert.ok(terminal.hasShown([
      `YOU HAVE FOUND ${NAMES.princess}`,
      'AND HELPED HER TO GET FREE',
      'YOU WIN WITH 128 DAYS LEFT',
    ].join('\n')));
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
    const { game, terminal } = createGame();
    game.days = 0;
    await game.takeTurn();

    assert.ok(game.isGameOver);
    assert.ok(terminal.hasShown('SORRY  TIME RAN OUT'));
  });

  test('comes when too few helpers are still alive', async () => {
    const { game, terminal } = createGame();
    game.masters.slice(0, 4).forEach((master) => {
      master.status = HelperStatus.DEAD;
    });
    await game.takeTurn();

    assert.ok(game.isGameOver);
    assert.ok(terminal.hasShown('THERE ARE NOT ENOUGH HELPERS'));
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
    const { game, terminal } = createGame({ store });
    game.score = 500;
    await game.finishGame();

    assert.deepEqual(game.highScores, [
      { name: 'TESTER', score: 500, hasWon: false },
    ]);
    assert.ok(terminal.hasShown('COULD NOT BE SAVED'));
  });

  test('the menu can play again or quit', async () => {
    const { game } = createGame({ keys: ['1', 'X', '2', '3'] });

    assert.equal(await game.showEndMenu(), true);
    assert.equal(await game.showEndMenu(), false);
  });

  test('with buttons, Continue leads back to the title screen', async () => {
    const { game, terminal } = createGame();
    terminal.hasButtons = true;

    assert.equal(await game.showEndMenu(), true);
    assert.equal(terminal.pauseCount, 1);
    assert.equal(terminal.titleScreenCount, 1);
    assert.ok(!terminal.hasShown('PRESS'));
  });

  test('the name question disappears once answered', async () => {
    const { game, terminal } = createGame();
    game.score = 500;
    await game.finishGame();

    assert.ok(terminal.hasShown('PLEASE ENTER YOUR NAME'));
    assert.equal(terminal.messages.at(-1), '');
  });
});

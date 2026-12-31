import {
  CellType,
  DIRECTIONS,
  HelperStatus,
  LOOK_KEYS,
  MAP_COLUMNS,
  MAP_ROWS,
  MAX_NAME_LENGTH,
  MOVE_KEYS,
  POINTS,
  RULES,
} from './constants.js';
import { insertHighScore, isHighScore } from './highScoreList.js';
import { NAMES } from './names.js';
import { Sound, createFightSound } from './sounds.js';

const SHORT_PAUSE_MS = 1200;
const MESSAGE_PAUSE_MS = 2500;
const LONG_PAUSE_MS = 6000;

const MESSAGE_LINE_COUNT = 4;

export class Game {
  /**
   * @param {object} terminal draws the screen and reads the player's keys
   *   (Terminal in a console, BrowserScreen on the web site)
   * @param {object} highScoreStore loads and saves the high scores
   * @param {() => number} random returns a number from 0 up to, not including, 1
   */
  constructor(terminal, highScoreStore, random = Math.random) {
    this.terminal = terminal;
    this.highScoreStore = highScoreStore;
    this.random = random;

    // Loaded at the end of each game, when they are needed.
    this.highScores = [];

    this.resetGame();
  }

  // ==========================================================================
  // Program flow
  // ==========================================================================

  async run() {
    await this.terminal.showTitleScreen();

    let wantsToPlay = true;

    while (wantsToPlay) {
      await this.playOneGame();
      wantsToPlay = await this.showEndMenu();
    }
  }

  /** Plays from the introduction until the player wins or loses. */
  async playOneGame() {
    this.resetGame();
    await this.showIntroduction();

    this.placeEverythingOnMap();

    // The adventure starts in one of the temples (line 410).
    const startingTemple = this.pickRandom(this.findCells(CellType.TEMPLE));
    this.movePlayerTo(startingTemple);
    await this.visitTemple(startingTemple);

    while (!this.isGameOver) {
      await this.takeTurn();
    }

    await this.finishGame();
  }

  // ==========================================================================
  // Setting up a new game (lines 280-410)
  // ==========================================================================

  resetGame() {
    this.days = RULES.STARTING_DAYS;
    this.score = 0;
    this.isGameOver = false;
    this.hasWon = false;
    this.hasEnteredName = false;
    this.player = null;
    this.messageLines = Array(MESSAGE_LINE_COUNT).fill('');

    // The original forgot to reset the helpers when playing again, so its
    // second game could freeze while searching for a priest still available.
    this.priests = this.createHelpers(NAMES.priests);
    this.masters = this.createHelpers(NAMES.masters);

    this.map = [];

    for (let row = 0; row < MAP_ROWS; row += 1) {
      const cells = [];

      for (let column = 0; column < MAP_COLUMNS; column += 1) {
        cells.push({
          row,
          column,
          type: CellType.EMPTY,
          isRevealed: false,
        });
      }

      this.map.push(cells);
    }
  }

  createHelpers(names) {
    return names.map((name) => ({ name, status: HelperStatus.AVAILABLE }));
  }

  placeEverythingOnMap() {
    for (const name of NAMES.temples) {
      this.placeOnMap({
        type: CellType.TEMPLE,
        name,
        priestsLeft: RULES.PRIESTS_PER_TEMPLE,
        mastersLeft: RULES.MASTERS_PER_TEMPLE,
        adviceLeft: RULES.ADVICE_PER_TEMPLE,
      });
    }

    for (const name of NAMES.mystics) {
      this.placeOnMap({ type: CellType.MYSTIC, name });
    }

    for (let count = 0; count < RULES.OUTLAW_BAND_COUNT; count += 1) {
      const outlawCount = this.randomInteger(
        RULES.SMALLEST_OUTLAW_BAND,
        RULES.LARGEST_OUTLAW_BAND,
      );

      this.placeOnMap({ type: CellType.OUTLAWS, outlawCount });
    }

    // Only one of the dungeons holds the princess.
    const princessDungeonName = this.pickRandom(NAMES.dungeons);

    for (const name of NAMES.dungeons) {
      this.placeOnMap({
        type: CellType.DUNGEON,
        name,
        holdsPrincess: name === princessDungeonName,
        wasVisited: false,
      });
    }
  }

  /** Puts something on a random empty square. */
  placeOnMap(contents) {
    const cell = this.pickRandom(this.findCells(CellType.EMPTY));
    Object.assign(cell, contents);
  }

  async showIntroduction() {
    this.terminal.playSounds(Sound.INTRODUCTION);
    this.showMessage(
      `Honourable ${NAMES.hero},`,
      'You have 128 days',
      `to rescue Princess ${NAMES.princess}`,
      'from the outlaws.',
    );
    await this.terminal.pause(LONG_PAUSE_MS);

    // On the web site, the buttons already show the keys.
    if (this.terminal.hasButtons) {
      return;
    }

    this.terminal.playSounds(Sound.INTRODUCTION);
    this.showMessage(
      '',
      'Keys active',
      'WASD to move, arrows to look',
      '(Y)es  (N)o',
    );
    await this.terminal.pause(LONG_PAUSE_MS);
  }

  // ==========================================================================
  // One turn (lines 430-570)
  // ==========================================================================

  async takeTurn() {
    if (this.days < 1) {
      this.showPrompt('Sorry, time ran out.', `${NAMES.princess} has been killed.`);
      await this.killPlayer();
      return;
    }

    if (!this.canStillOpenDungeon()) {
      this.showMessage(
        'There are not enough helpers',
        'left to open the dungeon.',
        `${NAMES.princess} is doomed to`,
        'a horrible death.',
      );
      await this.terminal.pause(MESSAGE_PAUSE_MS);
      this.isGameOver = true;
      return;
    }

    this.showPrompt('', '         Your move:');
    this.terminal.playSounds(Sound.CHIME, Sound.ENDLESS_WIND);
    const key = await this.waitForOneOf([
      ...Object.keys(MOVE_KEYS),
      ...Object.keys(LOOK_KEYS),
    ]);

    if (key in LOOK_KEYS) {
      await this.look(LOOK_KEYS[key]);
    } else {
      await this.move(MOVE_KEYS[key]);
    }
  }

  /** Checks that enough priests and masters are still alive to win. */
  canStillOpenDungeon() {
    const isAlive = (helper) => helper.status !== HelperStatus.DEAD;
    const livingPriests = this.priests.filter(isAlive).length;
    const livingMasters = this.masters.filter(isAlive).length;

    return (
      livingPriests >= RULES.PRIESTS_TO_OPEN_DUNGEON &&
      livingMasters >= RULES.MASTERS_TO_OPEN_DUNGEON
    );
  }

  /** Reveals a neighbouring square without going there. Costs one day. */
  async look(direction) {
    const cell = this.getNeighbour(this.player, direction);

    if (cell === null) {
      await this.showGreatWallMessage();
      return;
    }

    this.days -= 1;
    cell.isRevealed = true;
    this.showPrompt(
      `To the ${direction.name}`,
      `there is ${this.describeCell(cell)}`,
    );
    this.terminal.playSounds(Sound.LOOK, Sound.WIND);
    await this.terminal.pause(MESSAGE_PAUSE_MS);
  }

  describeCell(cell) {
    switch (cell.type) {
      case CellType.OUTLAWS:
        return `a band of ${cell.outlawCount} outlaws.`;
      case CellType.TEMPLE:
        return `the ${cell.name} Temple.`;
      case CellType.MYSTIC:
        return `${cell.name} the Mystic.`;
      case CellType.DUNGEON:
        return `the ${cell.name} Dungeon.`;
      default:
        return 'empty land.';
    }
  }

  /** Walks to a neighbouring square. Costs one day. */
  async move(direction) {
    const cell = this.getNeighbour(this.player, direction);

    if (cell === null) {
      await this.showGreatWallMessage();
      return;
    }

    this.days -= 1;
    this.movePlayerTo(cell);
    this.terminal.playSounds(Sound.FOOTSTEPS);

    switch (cell.type) {
      case CellType.OUTLAWS:
        await this.fightOutlaws(cell);
        break;
      case CellType.TEMPLE:
        await this.visitTemple(cell);
        break;
      case CellType.MYSTIC:
        await this.meetMystic(cell);
        break;
      case CellType.DUNGEON:
        await this.visitDungeon(cell);
        break;
      default:
        this.enterVacantArea(cell);
    }
  }

  async showGreatWallMessage() {
    this.showPrompt(
      'That is on the other side of',
      'the Great Wall. Try again.',
    );
    await this.terminal.pause(MESSAGE_PAUSE_MS);
  }

  /** Line 580. */
  enterVacantArea(cell) {
    cell.isRevealed = true;
    this.score += POINTS.VACANT_AREA;
    this.showMessage('You are in a vacant area.');
  }

  // ==========================================================================
  // Temples (lines 590-790)
  // ==========================================================================

  async visitTemple(temple) {
    temple.isRevealed = true;
    this.terminal.playSounds(Sound.TEMPLE);

    // On the web site, the buttons already show these choices.
    const menuLines = this.terminal.hasButtons
      ? []
      : ['(A)dvice', '(H)elp', '(L)eave'];

    while (true) {
      // Every choice made in a temple, even leaving, costs one day.
      this.days -= 1;

      if (this.isTempleUntouched(temple)) {
        this.score += POINTS.UNTOUCHED_TEMPLE;
      }

      this.showMessage(
        `This is the ${temple.name} Temple.`,
        ...menuLines,
      );
      this.terminal.playSounds(Sound.CHIME, Sound.ENDLESS_WIND);

      const key = await this.waitForOneOf(['A', 'H', 'L']);

      // Keep the temple's name but clear the menu.
      this.showMessage(`This is the ${temple.name} Temple.`);

      if (key === 'L') {
        return;
      }

      this.terminal.playSounds(Sound.WIND);

      if (key === 'A') {
        await this.askForAdvice(temple);
      } else {
        await this.askForHelp(temple);
      }
    }
  }

  isTempleUntouched(temple) {
    return (
      temple.priestsLeft === RULES.PRIESTS_PER_TEMPLE &&
      temple.mastersLeft === RULES.MASTERS_PER_TEMPLE &&
      temple.adviceLeft === RULES.ADVICE_PER_TEMPLE
    );
  }

  /** Reveals an undiscovered temple, mystic or dungeon. */
  async askForAdvice(temple) {
    let discovery = null;

    if (temple.adviceLeft > 0) {
      temple.adviceLeft -= 1;
      discovery = this.findUndiscoveredPlace();
    }

    // The original froze when there was nothing left to discover. Here the
    // player gets the same answer as when the temple has no advice left.
    if (discovery === null) {
      this.showPrompt('You must look to', 'your inner self for direction.');
      await this.terminal.pause(MESSAGE_PAUSE_MS);
      return;
    }

    const { cell, advice } = discovery;
    const mapReference = `${cell.column + 1}, ${cell.row + 1}`;

    cell.isRevealed = true;
    this.showPrompt(advice, `at map reference (${mapReference}).`);
    await this.terminal.pause(MESSAGE_PAUSE_MS);
  }

  findUndiscoveredPlace() {
    const topics = [
      { type: CellType.TEMPLE, advice: 'You may find some assistance' },
      { type: CellType.MYSTIC, advice: 'You must avoid the Mystic' },
      { type: CellType.DUNGEON, advice: 'The outlaws have a dungeon' },
    ];

    // Start with a random topic. If everything of that type is already known,
    // go on to the next one.
    const firstTopic = this.randomInteger(0, topics.length - 1);

    for (let offset = 0; offset < topics.length; offset += 1) {
      const { type, advice } = topics[(firstTopic + offset) % topics.length];
      const hiddenCells = this.findCells(type).filter((cell) => !cell.isRevealed);

      if (hiddenCells.length > 0) {
        return { cell: this.pickRandom(hiddenCells), advice };
      }
    }

    return null;
  }

  /** Asks a priest or a master to join the player. */
  async askForHelp(temple) {
    // One time out of three, a master is offered before a priest.
    const isMasterFirst = this.randomInteger(1, 3) === 3;
    const isPriestAvailable = temple.priestsLeft > 0;
    const isMasterAvailable = temple.mastersLeft > 0;

    if (isMasterAvailable && (isMasterFirst || !isPriestAvailable)) {
      temple.mastersLeft -= 1;
      this.score += POINTS.MASTER_JOINS;
      const master = this.recruitRandomHelper(this.masters);
      this.showPrompt(`Master ${master.name}`, 'will go with you.');
      this.terminal.playSounds(Sound.MASTER_JOINS, Sound.WIND);
    } else if (isPriestAvailable) {
      temple.priestsLeft -= 1;
      this.score += POINTS.PRIEST_JOINS;
      const priest = this.recruitRandomHelper(this.priests);
      this.showPrompt(`Priest ${priest.name}`, 'will go with you.');
      this.terminal.playSounds(Sound.PRIEST_JOINS, Sound.WIND);
    } else {
      this.showPrompt(
        'Sorry, no priests or masters',
        'left to spare in this temple.',
      );
    }

    await this.terminal.pause(MESSAGE_PAUSE_MS);
  }

  recruitRandomHelper(helpers) {
    const availableHelpers = helpers.filter(
      (helper) => helper.status === HelperStatus.AVAILABLE,
    );
    const helper = this.pickRandom(availableHelpers);

    helper.status = HelperStatus.TRAVELLING;
    return helper;
  }

  // ==========================================================================
  // Outlaws (lines 800-950)
  // ==========================================================================

  async fightOutlaws(cell) {
    const { outlawCount } = cell;

    cell.isRevealed = true;
    this.days -= 1;
    this.showMessage(
      'Oh no, you ran into a band of',
      `${outlawCount} outlaws.`,
    );
    this.terminal.playSounds(
      createFightSound(outlawCount, this.random),
      Sound.WIND,
    );
    await this.terminal.pause(MESSAGE_PAUSE_MS);

    const helpersToSurvive = outlawCount / RULES.OUTLAWS_PER_HELPER_TO_SURVIVE;

    if (this.countHelpers() < helpersToSurvive) {
      this.showMessage('', 'You have been killed', 'by the outlaws.');
      await this.killPlayer();
      return;
    }

    if (this.random() < RULES.CHANCE_TO_WIN_FIGHT) {
      await this.winFight(cell);
    } else {
      await this.loseFight(cell);
    }
  }

  async winFight(cell) {
    const { outlawCount } = cell;
    const extraDays = this.randomInteger(1, 3);

    this.clearCell(cell);
    this.score += outlawCount * POINTS.PER_OUTLAW_KILLED;

    // The message includes the day already counted when the fight started.
    this.days -= extraDays;
    this.showMessage(
      'All of the outlaws have been killed.',
      'Good fight, but it took',
      `${extraDays + 1} days to defeat them.`,
    );

    const helpersToStayUnharmed =
      outlawCount / RULES.OUTLAWS_PER_HELPER_TO_WIN_UNHARMED;

    if (this.countHelpers() <= helpersToStayUnharmed) {
      await this.sufferCasualties();
    } else {
      await this.terminal.pause(MESSAGE_PAUSE_MS);
    }

    this.enterVacantArea(cell);
  }

  /**
   * Some helpers die in the battle: priests first, then masters.
   * Each one is shown in turn on the last line, under the result of the battle.
   */
  async sufferCasualties() {
    const maxCasualties = Math.min(
      this.countHelpers(),
      RULES.MAX_CASUALTIES_PER_FIGHT,
    );
    let casualtiesLeft = this.randomInteger(1, maxCasualties);

    while (casualtiesLeft > 0 && this.countPriests() > 0) {
      const priest = this.killRandomHelper(this.priests);

      casualtiesLeft -= 1;
      this.score += POINTS.PRIEST_DIES;
      this.showLastLine(`Priest ${priest.name} dies fighting the outlaws.`);
      this.terminal.playSounds(Sound.HELPER_DIES, Sound.WIND);
      await this.terminal.pause(MESSAGE_PAUSE_MS);
    }

    const masterCasualties = Math.min(casualtiesLeft, this.countMasters());

    for (let count = 0; count < masterCasualties; count += 1) {
      const master = this.killRandomHelper(this.masters);

      this.showLastLine(`Master ${master.name} dies in the battle.`);
      this.terminal.playSounds(Sound.HELPER_DIES, Sound.WIND);
      await this.terminal.pause(MESSAGE_PAUSE_MS);
    }

    // Quirk kept from the original: this penalty applies once however many
    // masters died, and also when only priests died but some priests remain.
    if (masterCasualties > 0 || this.countPriests() > 0) {
      this.score += POINTS.COSTLY_BATTLE;
    }
  }

  /** The player loses every helper and flees. The outlaws stay there. */
  async loseFight(cell) {
    this.showMessage(
      'All your assistants have',
      'been killed by the outlaws.',
      'You barely escape',
      'with your life.',
    );

    for (const helper of [...this.priests, ...this.masters]) {
      if (helper.status === HelperStatus.TRAVELLING) {
        helper.status = HelperStatus.DEAD;
      }
    }

    // Flee to a neighbouring square already known to be empty, if any.
    const escapeDirections = [
      DIRECTIONS.S,
      DIRECTIONS.N,
      DIRECTIONS.E,
      DIRECTIONS.W,
    ];
    const escapeCell = escapeDirections
      .map((direction) => this.getNeighbour(cell, direction))
      .find((neighbour) => (
        neighbour !== null &&
        neighbour.isRevealed &&
        neighbour.type === CellType.EMPTY
      ));

    if (escapeCell) {
      this.movePlayerTo(escapeCell);
    }

    this.draw();
    await this.terminal.pause(MESSAGE_PAUSE_MS);
  }

  killRandomHelper(helpers) {
    const helper = this.pickRandom(this.getTravelling(helpers));

    helper.status = HelperStatus.DEAD;
    return helper;
  }

  // ==========================================================================
  // Mystics (lines 1020-1070)
  // ==========================================================================

  async meetMystic(cell) {
    cell.isRevealed = true;
    this.showMessage(
      'You are now in the land of',
      `${cell.name} the Mystic.`,
    );
    this.terminal.playSounds(Sound.MYSTIC, Sound.WIND);
    await this.terminal.pause(MESSAGE_PAUSE_MS);

    const canDefeatMystic =
      this.countPriests() >= RULES.PRIESTS_TO_DEFEAT_MYSTIC &&
      this.countMasters() >= RULES.MASTERS_TO_DEFEAT_MYSTIC;

    if (canDefeatMystic) {
      await this.defeatMystic(cell);
      return;
    }

    // Without enough helpers, there is one chance out of two to survive.
    const isTeleported = this.randomInteger(1, 2) === 1;

    if (isTeleported) {
      const destination = this.pickRandom(this.findCells(CellType.EMPTY));

      this.movePlayerTo(destination);
      this.showPrompt(
        'The Mystic has cast a spell.',
        'You are now somewhere else.',
      );
      await this.terminal.pause(MESSAGE_PAUSE_MS);
      this.enterVacantArea(destination);
    } else {
      this.showPrompt('The Mystic has made you', 'kill yourself.');
      await this.killPlayer();
    }
  }

  async defeatMystic(cell) {
    // From 2 to 13 days, or less when time is almost out.
    const dayRange = Math.min(12, this.days - 1);
    const daysTaken = Math.floor(dayRange * this.random() + 2);

    this.clearCell(cell);
    this.days -= daysTaken;
    this.score += POINTS.MYSTIC_DEFEATED;
    this.showPrompt(
      'You have defeated the Mystic',
      `but took ${daysTaken} days to do it.`,
    );
    await this.terminal.pause(MESSAGE_PAUSE_MS);

    this.enterVacantArea(cell);
  }

  // ==========================================================================
  // Dungeons (lines 960-1010)
  // ==========================================================================

  async visitDungeon(dungeon) {
    dungeon.isRevealed = true;

    if (!dungeon.wasVisited) {
      dungeon.wasVisited = true;
      this.score += POINTS.FIRST_DUNGEON_VISIT;
    }

    this.showMessage('You are at the', `${dungeon.name} Dungeon.`);
    this.terminal.playSounds(Sound.DUNGEON, Sound.WIND);

    const hasEnoughHelpers =
      this.countPriests() >= RULES.PRIESTS_TO_OPEN_DUNGEON &&
      this.countMasters() >= RULES.MASTERS_TO_OPEN_DUNGEON;

    if (!hasEnoughHelpers) {
      this.showPrompt(
        "You don't have enough priests",
        'and masters to open it.',
      );
      await this.terminal.pause(MESSAGE_PAUSE_MS);
      return;
    }

    this.showPrompt('Do you want to open', 'the dungeon?');
    this.terminal.playSounds(Sound.CHIME, Sound.ENDLESS_WIND);
    const key = await this.waitForOneOf(['Y', 'N']);

    if (key === 'N') {
      return;
    }

    if (dungeon.holdsPrincess) {
      await this.winGame();
      return;
    }

    const daysLost = this.randomInteger(2, 4);

    this.days -= daysLost;
    this.showPrompt(
      `Wrong dungeon! ${NAMES.princess} is not`,
      `here. You lose ${daysLost} days.`,
    );
    await this.terminal.pause(MESSAGE_PAUSE_MS);
  }

  // ==========================================================================
  // End of the game (lines 1000 and 1080-1170)
  // ==========================================================================

  async winGame() {
    this.score += this.days * POINTS.PER_DAY_LEFT;
    this.score += POINTS.PRINCESS_RESCUED;
    this.isGameOver = true;
    this.hasWon = true;

    this.showMessage(
      `You have found ${NAMES.princess}`,
      'and helped her to get free.',
      `You win with ${this.days} ${this.days === 1 ? 'day' : 'days'} left!`,
    );
    this.terminal.playSounds(Sound.VICTORY);
    await this.terminal.pause(LONG_PAUSE_MS);
  }

  /** Replaces the player with a grave. The reason is already on screen. */
  async killPlayer() {
    const cell = this.map[this.player.row][this.player.column];

    cell.type = CellType.GRAVE;
    cell.isRevealed = true;
    this.player = null;
    this.isGameOver = true;

    this.draw();
    await this.terminal.pause(MESSAGE_PAUSE_MS);
  }

  /** Reveals the map and records the score if it is high enough. */
  async finishGame() {
    for (const cell of this.map.flat()) {
      cell.isRevealed = true;
    }

    this.draw();
    this.terminal.playSounds(Sound.REVEAL);

    await this.loadHighScores();

    if (isHighScore(this.highScores, this.score)) {
      const name = await this.askForName();
      this.hasEnteredName = true;
      this.showMessage();
      await this.saveHighScore({
        name,
        score: this.score,
        hasWon: this.hasWon,
      });
    }
  }

  async loadHighScores() {
    try {
      this.highScores = await this.highScoreStore.load();
    } catch (error) {
      // Go on with the scores already known.
      console.error('Could not load the high scores:', error);
    }
  }

  async saveHighScore(entry) {
    try {
      this.highScores = await this.highScoreStore.add(entry);
    } catch (error) {
      // Keep playing: the score is still remembered until the game closes.
      this.highScores = insertHighScore(this.highScores, entry);
      this.showMessage('', 'Your high score', 'could not be saved.');
      await this.terminal.pause(MESSAGE_PAUSE_MS);
    }
  }

  /** Reads a name made only of letters, as in the original. */
  askForName() {
    this.showMessage('', 'Please enter your name:');
    this.terminal.playSounds(Sound.BEEP);

    return this.terminal.readName(MAX_NAME_LENGTH, (typedName) => {
      this.showPrompt('', `> ${typedName}_`);
    });
  }

  /** Returns true to play again, or false to quit. */
  async showEndMenu() {
    // The web site always shows a button for the high scores, and has nothing
    // to quit to. The player only has to go back to the title screen.
    if (this.terminal.hasButtons) {
      // Entering a name already gave the time to look at the map.
      if (!this.hasEnteredName) {
        await this.terminal.pause();
      }

      await this.terminal.showTitleScreen();
      return true;
    }

    while (true) {
      this.showMessage(
        '',
        'Press 1 for the high score list',
        'Press 2 to play',
        'Press 3 to quit',
      );
      this.terminal.playSounds(Sound.BEEP);
      const key = await this.waitForOneOf(['1', '2', '3']);

      if (key === '3') {
        return false;
      }

      if (key === '2') {
        this.showMessage('', 'Your wish is my command.');
        await this.terminal.pause(SHORT_PAUSE_MS);
        return true;
      }

      this.terminal.drawHighScores(this.highScores);
      await this.terminal.waitForKey();
      this.terminal.playSounds(Sound.REVEAL);
    }
  }

  // ==========================================================================
  // Map helpers
  // ==========================================================================

  findCells(type) {
    return this.map.flat().filter((cell) => cell.type === type);
  }

  /** Returns the next square in a direction, or null beyond the Great Wall. */
  getNeighbour(position, direction) {
    const row = position.row + direction.rowStep;
    const column = position.column + direction.columnStep;

    return this.map[row]?.[column] ?? null;
  }

  movePlayerTo(cell) {
    this.player = { row: cell.row, column: cell.column };
  }

  clearCell(cell) {
    cell.type = CellType.EMPTY;
  }

  // ==========================================================================
  // Priests and masters
  // ==========================================================================

  getTravelling(helpers) {
    return helpers.filter((helper) => helper.status === HelperStatus.TRAVELLING);
  }

  countPriests() {
    return this.getTravelling(this.priests).length;
  }

  countMasters() {
    return this.getTravelling(this.masters).length;
  }

  countHelpers() {
    return this.countPriests() + this.countMasters();
  }

  // ==========================================================================
  // Random numbers
  // ==========================================================================

  /** Returns a whole number between two limits, both included. */
  randomInteger(minimum, maximum) {
    const valueCount = maximum - minimum + 1;
    return minimum + Math.floor(this.random() * valueCount);
  }

  pickRandom(items) {
    return items[this.randomInteger(0, items.length - 1)];
  }

  // ==========================================================================
  // Screen and keyboard
  // ==========================================================================

  /** Ignores every key except the ones listed. */
  async waitForOneOf(allowedKeys) {
    while (true) {
      const key = await this.terminal.waitForKey(allowedKeys);

      if (allowedKeys.includes(key)) {
        // Don't let old sounds pile up when the player is quick.
        this.terminal.stopSounds();
        return key;
      }
    }
  }

  /** Replaces all four message lines. */
  showMessage(...lines) {
    this.messageLines = Array.from(
      { length: MESSAGE_LINE_COUNT },
      (unused, index) => lines[index] ?? '',
    );
    this.draw();
  }

  /** Replaces only the last two message lines. */
  showPrompt(firstLine, secondLine) {
    const [topLine, nextLine] = this.messageLines;
    this.showMessage(topLine, nextLine, firstLine, secondLine);
  }

  /** Replaces only the last message line. */
  showLastLine(line) {
    this.showMessage(...this.messageLines.slice(0, -1), line);
  }

  draw() {
    this.terminal.drawGame({
      days: this.days,
      priestCount: this.countPriests(),
      masterCount: this.countMasters(),
      score: this.score,
      map: this.map,
      player: this.player,
      messageLines: this.messageLines,
    });
  }
}

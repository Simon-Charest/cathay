import readline from 'node:readline';

import {
  CellType,
  HIGH_SCORE_COUNT,
  LOGO_BITMAP,
  LOOK_KEYS,
  MAP_COLUMNS,
  NAME_LETTER,
  SIGNATURE_BITMAP,
} from '../public/game/constants.js';
import { KeyQueue } from '../public/game/keyQueue.js';
import { createLines, getText, splitNames } from '../public/game/language.js';

const ENTER_ALTERNATE_SCREEN = '\x1b[?1049h';
const LEAVE_ALTERNATE_SCREEN = '\x1b[?1049l';
const HIDE_CURSOR = '\x1b[?25l';
const SHOW_CURSOR = '\x1b[?25h';
const MOVE_CURSOR_HOME = '\x1b[H';
const CLEAR_TO_END_OF_LINE = '\x1b[K';
const CLEAR_TO_END_OF_SCREEN = '\x1b[J';

const TITLE_PAUSE_MS = 6000;
// Width of the title and of the high score list.
const PAGE_WIDTH = 64;

const TILE_WIDTH = 4;
const TILE_HEIGHT = 2;

// --- Terminal colours (ANSI escape codes) -----------------------------------

const Color = Object.freeze({
  RESET: '\x1b[0m',
  NAME: '\x1b[1m', // bold, which most terminals show in bright white
  PLAYER: '\x1b[1;30;47m', // bold black on white
  RED: '\x1b[91m',
  GREEN: '\x1b[32m',
  YELLOW: '\x1b[93m',
  MAGENTA: '\x1b[95m',
  CYAN: '\x1b[96m',
  WHITE: '\x1b[97m',
  GRAY: '\x1b[90m',
});

// --- Map tiles: two lines of four characters each ---------------------------

const UNKNOWN_TILE = {
  color: Color.GRAY,
  lines: ['░░░░', '░░░░'],
};

const TILES = Object.freeze({
  [CellType.EMPTY]: { color: Color.GREEN, lines: [" . '", "'  ."] },
  [CellType.OUTLAWS]: { color: Color.RED, lines: ['_\\/_', ' /\\ '] },
  [CellType.TEMPLE]: { color: Color.YELLOW, lines: ['_/\\_', '|__|'] },
  [CellType.MYSTIC]: { color: Color.MAGENTA, lines: [' () ', '/||\\'] },
  [CellType.DUNGEON]: { color: Color.CYAN, lines: ['|^^|', '|##|'] },
  [CellType.GRAVE]: { color: Color.WHITE, lines: [' _|_', '  | '] },
});

/**
 * Turns a bitmap into lines of text.
 * Half-block characters let each text line show two rows of pixels.
 */
function bitmapToLines(columns) {
  const pixelRowCount = columns[0].length / 2;

  // Returns the 8 pixels of every column on one row, as a string of 0s and 1s.
  const readPixelRow = (row) => {
    const bytes = columns.map((column) => column.slice(row * 2, row * 2 + 2));
    const bits = bytes.map((byte) => parseInt(byte, 16).toString(2).padStart(8, '0'));
    return bits.join('');
  };

  const lines = [];

  for (let row = 0; row < pixelRowCount; row += 2) {
    const upperPixels = readPixelRow(row);
    const lowerPixels = readPixelRow(row + 1);
    let line = '';

    for (let x = 0; x < upperPixels.length; x += 1) {
      const hasUpper = upperPixels[x] === '1';
      const hasLower = lowerPixels[x] === '1';

      if (hasUpper && hasLower) {
        line += '█';
      } else if (hasUpper) {
        line += '▀';
      } else if (hasLower) {
        line += '▄';
      } else {
        line += ' ';
      }
    }

    lines.push(line);
  }

  return lines;
}

function centre(text) {
  return ' '.repeat(Math.max(0, Math.floor((PAGE_WIDTH - text.length) / 2))) + text;
}

/** Plays the game in a console: everything that touches the terminal: drawing, reading keys and waiting. */
export class Terminal {
  constructor(input = process.stdin, output = process.stdout) {
    this.input = input;
    this.output = output;

    this.keyQueue = new KeyQueue();

    // Tells the game to list the choices in its messages.
    this.hasButtons = false;
  }

  // --- Setup and cleanup ----------------------------------------------------

  open() {
    readline.emitKeypressEvents(this.input);
    this.input.setRawMode(true);
    this.input.on('keypress', (text, key) => this.handleKeypress(key));
    this.input.resume();
    this.output.write(ENTER_ALTERNATE_SCREEN + HIDE_CURSOR);
  }

  close() {
    this.input.setRawMode(false);
    this.input.pause();
    this.output.write(Color.RESET + SHOW_CURSOR + LEAVE_ALTERNATE_SCREEN);
  }

  // --- Keyboard -------------------------------------------------------------

  handleKeypress(key) {
    // In raw mode, Ctrl+C reaches the program as an ordinary key.
    if (key.ctrl && key.name === 'c') {
      this.close();
      process.exit(0);
    }

    const keyName = this.getKeyName(key);

    if (keyName !== null) {
      this.keyQueue.press(keyName);
    }
  }

  /** Returns "ENTER", "BACKSPACE", an arrow, the character typed, or null. */
  getKeyName(key) {
    if (key.name === 'return' || key.name === 'enter') {
      return 'ENTER';
    }

    if (key.name === 'backspace') {
      return 'BACKSPACE';
    }

    // Arrow keys: "up" becomes "UP", and so on.
    const upperCaseName = key.name?.toUpperCase();

    if (upperCaseName in LOOK_KEYS) {
      return upperCaseName;
    }

    const text = key.sequence ?? '';
    const isPrintable = /^[ -~]$/.test(text) || NAME_LETTER.test(text);
    return isPrintable ? text : null;
  }

  /** Waits for any key and returns its name, always in upper case. */
  async waitForKey() {
    const key = await this.keyQueue.waitForKey();
    return key.toUpperCase();
  }

  /** Leaves a message on screen for a while. Pressing a key ends the wait. */
  pause(milliseconds) {
    return this.keyQueue.pause(milliseconds);
  }

  /** Reads a name, calling showName each time it changes. */
  async readName(maxLength, showName) {
    let name = '';

    while (true) {
      showName(name);
      // Straight from the queue, to keep upper and lower case as typed.
      const key = await this.keyQueue.waitForKey();

      if (key === 'ENTER') {
        return name;
      }

      if (key === 'BACKSPACE') {
        name = name.slice(0, -1);
      } else if (NAME_LETTER.test(key) && name.length < maxLength) {
        name += key;
      }
    }
  }

  // --- Sounds ---------------------------------------------------------------
  // A console cannot play notes, so this version of the game is silent.

  playSounds() {}

  stopSounds() {}

  // --- Drawing --------------------------------------------------------------

  /** Replaces the whole screen with the given lines. */
  drawLines(lines) {
    const text = lines
      .map((line) => line + Color.RESET + CLEAR_TO_END_OF_LINE)
      .join('\r\n');

    this.output.write(MOVE_CURSOR_HOME + text + CLEAR_TO_END_OF_SCREEN);
  }

  async showTitleScreen() {
    this.drawTitleScreen();
    await this.pause(TITLE_PAUSE_MS);
  }

  drawTitleScreen() {
    const logoLines = bitmapToLines(LOGO_BITMAP);
    const signatureLines = bitmapToLines(SIGNATURE_BITMAP);

    this.drawLines([
      '',
      ...createLines('title').map((line) => centre(line())),
      '',
      ...logoLines.map((line) => Color.RED + line),
      '',
      centre(getText('terminal.by')),
      '',
      ...signatureLines.map((line) => Color.CYAN + line),
      '',
      Color.GRAY + centre(getText('terminal.titleHelp')),
    ]);
  }

  /** Draws the status, the map and the four message lines. */
  drawGame({ days, priestCount, masterCount, score, map, player, messageLines }) {
    const labels = [
      getText('screen.days').padEnd(8),
      getText('screen.priests').padEnd(10),
      getText('screen.masters').padEnd(9),
      getText('screen.score'),
    ];
    const statusValues = [
      String(Math.max(days, 0)).padEnd(8),
      String(priestCount).padEnd(10),
      String(masterCount).padEnd(9),
      String(score),
    ];

    this.drawLines([
      `${Color.WHITE} ${labels.join('')}`,
      ` ${statusValues.join('')}`,
      ...this.buildMapLines(map, player),
      ...messageLines.map((line) => ` ${this.highlightNames(line)}`),
    ]);
  }

  highlightNames(line) {
    return splitNames(line)
      .map(({ text, isName }) => (
        isName ? Color.NAME + text + Color.RESET : text
      ))
      .join('');
  }

  /** Builds the map, surrounded by the Great Wall. */
  buildMapLines(map, player) {
    const wall = `${Color.RED}█${Color.RESET}`;
    const horizontalWall = Color.RED + '█'.repeat(MAP_COLUMNS * TILE_WIDTH + 2);
    const lines = [horizontalWall];

    map.forEach((cells, row) => {
      for (let tileLine = 0; tileLine < TILE_HEIGHT; tileLine += 1) {
        const tileParts = cells.map((cell, column) => {
          const isPlayerHere =
            player !== null && player.row === row && player.column === column;

          return this.buildTileLine(cell, tileLine, isPlayerHere);
        });

        lines.push(wall + tileParts.join('') + wall);
      }
    });

    lines.push(horizontalWall);
    return lines;
  }

  /** Builds one of the two text lines of a map tile. */
  buildTileLine(cell, tileLine, isPlayerHere) {
    const tile = cell.isRevealed ? TILES[cell.type] : UNKNOWN_TILE;
    const color = isPlayerHere ? Color.PLAYER : tile.color;

    return color + tile.lines[tileLine] + Color.RESET;
  }

  drawHighScores(highScores) {
    const lineWidth = 22;
    const places = [];

    for (let index = 0; index < HIGH_SCORE_COUNT; index += 1) {
      const entry = highScores[index];
      const name = entry ? entry.name : '';
      const score = entry ? String(entry.score) : '';
      // A star marks the games where the princess was rescued.
      const star = entry?.hasWon ? '*' : ' ';
      const dots = '.'.repeat(lineWidth - name.length - score.length);

      const place = String(index + 1).padStart(2);
      places.push(`${place}. ${name}${dots}${score}${star}`);
    }

    // Two columns, because the whole list is taller than the window.
    const rowCount = Math.ceil(places.length / 2);
    const rows = places
      .slice(0, rowCount)
      .map((place, row) => `  ${place}    ${places[rowCount + row] ?? ''}`);

    this.drawLines([
      '',
      centre(getText('screen.highScoreList')),
      '',
      ...rows,
      '',
      centre(getText('terminal.anyKey')),
    ]);
  }
}

import {
  HIGH_SCORE_COUNT,
  CellType,
  LOGO_BITMAP,
  MAP_COLUMNS,
  MAP_ROWS,
  SIGNATURE_BITMAP,
} from './game/constants.js';
import { KeyQueue } from './game/keyQueue.js';
import { splitNames } from './game/names.js';
import { Sound } from './game/sounds.js';
import { SoundPlayer } from './soundPlayer.js';
import * as sprites from './sprites.js';

const { Palette } = sprites;

// All positions are in pixels of the original 256 x 192 screen.
const CHARACTER_SIZE = 8;
const TILE_SIZE = 16;
const MAP_LEFT = 24;
const MAP_TOP = 8;

// Each map square is a tile, sometimes with a coloured sprite on top.
const TILES = {
  [CellType.EMPTY]: { bitmap: sprites.EMPTY_TILE },
  [CellType.OUTLAWS]: { bitmap: sprites.OUTLAWS_TILE },
  [CellType.TEMPLE]: {
    bitmap: sprites.TEMPLE_TILE,
    sprite: sprites.TEMPLE_SPRITE,
    spriteColor: Palette.LIGHT_YELLOW,
  },
  [CellType.MYSTIC]: {
    bitmap: sprites.MYSTIC_TILE,
    sprite: sprites.MYSTIC_SPRITE,
    spriteColor: Palette.WHITE,
  },
  [CellType.DUNGEON]: {
    bitmap: sprites.DUNGEON_TILE,
    sprite: sprites.DUNGEON_SPRITE,
    spriteColor: Palette.DARK_RED,
  },
  [CellType.GRAVE]: {
    bitmap: sprites.GRAVE_TILE,
    color: Palette.GRAY,
    background: Palette.BLACK,
  },
};

// Ends a pause or leaves a screen. No other key does.
const CONTINUE_KEY = 'C';
// Turns the sound on or off at any time.
const SOUND_KEY = 'O';
// Opens or closes the high score list at any time.
const HIGH_SCORES_KEY = 'I';

// Browser names of the arrow keys, and the names used by the game.
const BROWSER_ARROW_KEYS = {
  ArrowUp: 'UP',
  ArrowLeft: 'LEFT',
  ArrowDown: 'DOWN',
  ArrowRight: 'RIGHT',
};

// Labels of the arrow buttons. The other direction buttons show their letter.
const ARROW_LABELS = {
  UP: '↑',
  LEFT: '←',
  DOWN: '↓',
  RIGHT: '→',
};

// Labels of the buttons that are not on the map.
const MENU_LABELS = {
  L: '(L)eave',
  A: '(A)dvice',
  H: '(H)elp',
  Y: '(Y)es',
  N: '(N)o',
  [CONTINUE_KEY]: '(C)ontinue',
};

// What screen readers say for the direction buttons.
const SPOKEN_LABELS = {
  W: 'Move north, W',
  A: 'Move west, A',
  S: 'Move south, S',
  D: 'Move east, D',
  UP: 'Look north, up arrow',
  LEFT: 'Look west, left arrow',
  DOWN: 'Look south, down arrow',
  RIGHT: 'Look east, right arrow',
};

// The title tune counts as heard once this much of it has played.
const TUNE_HEARD_MS = 300;

const findElement = (id) => document.getElementById(id);

/** Plays the game in a web page: drawing, keyboard and on-screen buttons. */
export class BrowserScreen {
  /** @param {object} highScoreStore loads the high scores */
  constructor(highScoreStore) {
    this.highScoreStore = highScoreStore;
    this.areHighScoresOpen = false;
    this.keyQueue = new KeyQueue();
    this.soundPlayer = new SoundPlayer();
    this.hasButtons = true;

    this.canvas = findElement('map');
    this.context = this.canvas.getContext('2d');
    this.shownButtonKeys = [];

    document.addEventListener('keydown', (event) => this.handleKeydown(event));

    findElement('sound-button').addEventListener('click', () => this.toggleSound());
    this.updateSoundButton();

    findElement('high-scores-button').addEventListener('click', () => (
      this.toggleHighScores()
    ));
    findElement('close-high-scores-button').addEventListener('click', () => (
      this.closeHighScores()
    ));
  }

  // --- Sounds ---------------------------------------------------------------

  playSounds(...sounds) {
    this.soundPlayer.play(sounds);
  }

  stopSounds() {
    this.soundPlayer.stop();
  }

  toggleSound() {
    this.soundPlayer.toggleMute();
    this.updateSoundButton();
  }

  updateSoundButton() {
    const { isMuted } = this.soundPlayer;
    findElement('sound-button').textContent = isMuted
      ? 'Sound (o)ff'
      : 'Sound (o)n';
  }

  // --- Keyboard and buttons -------------------------------------------------

  handleKeydown(event) {
    const isShortcut = event.ctrlKey || event.altKey || event.metaKey;
    const isTypingName = event.target.closest('form') !== null;
    // Enter and the space bar already click the selected button.
    const isClickingButton =
      event.target.closest('button') !== null &&
      (event.key === 'Enter' || event.key === ' ');

    if (event.repeat || isShortcut || isTypingName || isClickingButton) {
      return;
    }

    const key = event.key.toUpperCase();

    // The keys handled first never reach the game.
    if (key === SOUND_KEY) {
      this.toggleSound();
    } else if (key === HIGH_SCORES_KEY) {
      this.toggleHighScores();
    } else if (this.areHighScoresOpen) {
      // The game waits behind the high score list.
      if (key === CONTINUE_KEY) {
        this.closeHighScores();
      }
    } else if (event.key in BROWSER_ARROW_KEYS) {
      // Keep the arrow keys from scrolling the page.
      event.preventDefault();
      this.keyQueue.press(BROWSER_ARROW_KEYS[event.key]);
    } else if (event.key.length === 1) {
      // Keep the space bar from scrolling the page.
      event.preventDefault();
      this.keyQueue.press(key);
    }
  }

  /**
   * Waits for a key. Shows one button for each allowed key.
   * Without allowed keys, waits until the player continues.
   */
  async waitForKey(allowedKeys) {
    if (allowedKeys) {
      this.showButtons(allowedKeys);
      return this.keyQueue.waitForKey();
    }

    this.showButtons([CONTINUE_KEY]);
    let key;

    do {
      key = await this.keyQueue.waitForKey();
    } while (key !== CONTINUE_KEY);

    return key;
  }

  /**
   * Leaves a message on screen until the player continues.
   * The game suggests a length of time, but it is only used in the terminal.
   */
  async pause() {
    // Ignore keys typed before the message appeared.
    this.keyQueue.clear();
    await this.waitForKey();
    this.stopSounds();
  }

  showButtons(keys) {
    // Keep the same buttons when possible, so the selected one stays selected.
    if (keys.join() === this.shownButtonKeys.join()) {
      return;
    }

    const isCompass = keys.includes('S');
    const labels = isCompass ? ARROW_LABELS : MENU_LABELS;
    const buttons = keys.map((key) => {
      const button = document.createElement('button');

      button.type = 'button';
      button.dataset.key = key;
      button.textContent = labels[key] ?? key;

      if (isCompass) {
        button.setAttribute('aria-label', SPOKEN_LABELS[key]);
      }

      button.addEventListener('click', () => this.keyQueue.press(key));
      return button;
    });

    const container = findElement('buttons');
    container.classList.toggle('compass', isCompass);
    container.replaceChildren(...buttons, ...(isCompass ? this.createCrossLabels() : []));
    this.shownButtonKeys = keys;
  }

  /** The words in the middle of the two crosses. */
  createCrossLabels() {
    return ['Move', 'Look'].map((text) => {
      const label = document.createElement('span');

      label.className = text.toLowerCase();
      label.textContent = text;
      // The spoken label of each button already says it.
      label.setAttribute('aria-hidden', 'true');
      return label;
    });
  }

  /** Asks for a name in a text box, so that phones show their keyboard. */
  readName(maxLength) {
    const form = findElement('name-form');
    const input = findElement('name-input');

    this.showButtons([]);
    input.value = '';
    form.hidden = false;
    input.focus();

    return new Promise((resolve) => {
      form.onsubmit = (event) => {
        event.preventDefault();
        form.hidden = true;

        const letters = input.value.replace(/[^A-Za-z]/g, '');
        resolve(letters.slice(0, maxLength));
      };
    });
  }

  // --- High scores ----------------------------------------------------------

  toggleHighScores() {
    if (this.areHighScoresOpen) {
      this.closeHighScores();
    } else {
      this.openHighScores();
    }
  }

  /** Shows the high score list in place of the game, which stays as it is. */
  async openHighScores() {
    const error = findElement('high-scores-error');

    this.areHighScoresOpen = true;
    findElement('game').hidden = true;
    findElement('high-scores').hidden = false;
    error.textContent = '';

    try {
      this.drawHighScores(await this.highScoreStore.load());
    } catch {
      this.drawHighScores([]);
      error.textContent = 'The high scores could not be loaded.';
    }
  }

  closeHighScores() {
    this.areHighScoresOpen = false;
    findElement('high-scores').hidden = true;
    findElement('game').hidden = false;

    // Go on typing if the list was opened while entering a name.
    if (!findElement('name-form').hidden) {
      findElement('name-input').focus();
    }
  }

  // --- Drawing --------------------------------------------------------------

  /**
   * Shows the title until the player continues.
   *
   * Browsers usually block sounds until the first click or key press. The tune
   * then starts at that moment, and goes on during the introduction.
   */
  async showTitleScreen() {
    this.drawTitleScreen();
    this.soundPlayer.unlock();
    this.playSounds(Sound.TITLE);
    const tuneLength = this.soundPlayer.getRemainingMilliseconds();

    await this.waitForKey();

    const timeLeft = this.soundPlayer.getRemainingMilliseconds();
    const wasTuneHeard = timeLeft < tuneLength - TUNE_HEARD_MS;

    if (wasTuneHeard) {
      this.stopSounds();
    }
  }

  drawTitleScreen() {
    // Remove what is left of the previous game.
    for (const id of ['days', 'priests', 'masters', 'score']) {
      findElement(id).textContent = '';
    }

    this.clearCanvas();

    // Each bitmap is 64 pixels wide, drawn at twice its size.
    const scale = 2;
    const left = (this.canvas.width - 64 * scale) / 2;
    this.drawBitmap(LOGO_BITMAP, left, 40, Palette.DARK_RED, scale);
    this.drawBitmap(SIGNATURE_BITMAP, left, 100, Palette.GRAY, scale);

    this.showMessage(['Merlin Programs', 'presents']);
  }

  drawGame({ days, priestCount, masterCount, score, map, player, messageLines }) {
    findElement('days').textContent = Math.max(days, 0);
    findElement('priests').textContent = priestCount;
    findElement('masters').textContent = masterCount;
    findElement('score').textContent = score;

    this.clearCanvas();
    this.drawOrnaments();
    this.drawGreatWall();
    map.flat().forEach((cell) => this.drawCell(cell));

    if (player !== null) {
      this.drawPlayer(player);
    }

    this.showMessage(messageLines);
  }

  drawHighScores(highScores) {
    const items = [];

    // Like the original, shows every place, even the empty ones.
    for (let index = 0; index < HIGH_SCORE_COUNT; index += 1) {
      const entry = highScores[index];
      const item = document.createElement('li');
      const score = document.createElement('span');

      // A star marks the games where the princess was rescued. The others get a
      // space, to keep the scores aligned.
      score.textContent = entry
        ? `${entry.score}${entry.hasWon ? '*' : '\u00a0'}`
        : '';
      item.append(entry ? `${entry.name} ` : '', score);
      items.push(item);
    }

    findElement('high-score-list').replaceChildren(...items);
  }

  showMessage(lines) {
    const text = lines.map((line) => line.trim()).join('\n').trim();
    const message = findElement('message');

    // Changing the text makes screen readers announce it again.
    if (message.textContent === text) {
      return;
    }

    const parts = splitNames(text).map(({ text: partText, isName }) => {
      const span = document.createElement('span');

      span.classList.toggle('name', isName);
      span.textContent = partText;
      return span;
    });

    message.replaceChildren(...parts);
  }

  clearCanvas() {
    this.context.fillStyle = Palette.BLACK;
    this.context.fillRect(0, 0, this.canvas.width, this.canvas.height);
  }

  /** Draws a picture made of 8-pixel-wide columns of hexadecimal bytes. */
  drawBitmap(columns, left, top, color, scale = 1) {
    this.context.fillStyle = color;

    columns.forEach((column, columnIndex) => {
      for (let y = 0; y < column.length / 2; y += 1) {
        const byte = parseInt(column.slice(y * 2, y * 2 + 2), 16);

        for (let x = 0; x < 8; x += 1) {
          // The leftmost pixel is the highest bit of the byte.
          const isPixelOn = (byte & (128 >> x)) !== 0;

          if (isPixelOn) {
            this.context.fillRect(
              left + (columnIndex * 8 + x) * scale,
              top + y * scale,
              scale,
              scale,
            );
          }
        }
      }
    });
  }

  drawCell(cell) {
    const tile = cell.isRevealed
      ? TILES[cell.type]
      : { bitmap: sprites.UNKNOWN_TILE };
    const left = MAP_LEFT + cell.column * TILE_SIZE;
    const top = MAP_TOP + cell.row * TILE_SIZE;

    this.context.fillStyle = tile.background ?? Palette.LIGHT_GREEN;
    this.context.fillRect(left, top, TILE_SIZE, TILE_SIZE);
    this.drawBitmap(tile.bitmap, left, top, tile.color ?? Palette.BLACK);

    if (tile.sprite) {
      this.drawBitmap(tile.sprite, left, top, tile.spriteColor);
    }
  }

  drawPlayer(player) {
    // The small figure stands at the bottom of the square, in the middle.
    const left = MAP_LEFT + player.column * TILE_SIZE + 4;
    const top = MAP_TOP + player.row * TILE_SIZE + 7;

    this.drawBitmap(sprites.PLAYER_SPRITE, left, top, Palette.WHITE);
  }

  drawGreatWall() {
    const left = MAP_LEFT - CHARACTER_SIZE;
    const right = MAP_LEFT + MAP_COLUMNS * TILE_SIZE;
    const top = MAP_TOP - CHARACTER_SIZE;
    const bottom = MAP_TOP + MAP_ROWS * TILE_SIZE;
    const color = Palette.DARK_RED;

    for (let x = MAP_LEFT; x < right; x += CHARACTER_SIZE) {
      this.drawBitmap(sprites.WALL_TOP, x, top, color);
      this.drawBitmap(sprites.WALL_BOTTOM, x, bottom, color);
    }

    for (let y = MAP_TOP; y < bottom; y += CHARACTER_SIZE) {
      this.drawBitmap(sprites.WALL_LEFT, left, y, color);
      this.drawBitmap(sprites.WALL_RIGHT, right, y, color);
    }

    for (const x of [left, right]) {
      for (const y of [top, bottom]) {
        this.drawBitmap(sprites.WALL_CORNER, x, y, color);
      }
    }
  }

  drawOrnaments() {
    const rightEdge = this.canvas.width - TILE_SIZE;

    for (let top = 16; top <= 112; top += 32) {
      this.drawBitmap(sprites.LEFT_ORNAMENT, 0, top, Palette.DARK_BLUE);
      this.drawBitmap(sprites.RIGHT_ORNAMENT, rightEdge, top, Palette.DARK_BLUE);
    }
  }
}

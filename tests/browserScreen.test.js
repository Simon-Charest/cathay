// Tests the web page's keys and buttons with a tiny imitation of a web page.
// No browser is opened and no sound is played.

import assert from 'node:assert/strict';
import { beforeEach, test } from 'node:test';

class FakeElement {
  constructor() {
    this.children = [];
    this.dataset = {};
    this.listeners = {};
    this.textContent = '';
    this.hidden = false;
    this.isFocused = false;
    this.classList = { toggle() {} };
  }

  addEventListener(type, listener) {
    this.listeners[type] = listener;
  }

  click() {
    this.listeners.click();
  }

  closest() {
    return null;
  }

  getContext() {
    return { fillRect() {} };
  }

  replaceChildren(...children) {
    this.children = children;
    this.textContent = children.map((child) => child.textContent).join('');
  }

  setAttribute(name, value) {
    this[name] = value;
  }

  append(...parts) {
    this.textContent = parts.map((part) => part.textContent ?? part).join('');
  }

  focus() {
    this.isFocused = true;
  }
}

let elements;
let keydownListeners;

globalThis.document = {
  getElementById(id) {
    elements[id] ??= new FakeElement();
    return elements[id];
  },
  createElement: () => new FakeElement(),
  documentElement: {},
  // The elements of index.html whose text comes from data/strings.json.
  querySelectorAll() {
    const element = document.getElementById('days-label');
    element.dataset.text = 'screen.days';
    return [element];
  },
  addEventListener(type, listener, options) {
    // Leave out the listener that turns the sound on.
    if (type === 'keydown' && !options?.capture) {
      keydownListeners.push(listener);
    }
  },
};

const { BrowserScreen, useSavedLanguage } = await import('../public/browserScreen.js');
const { getLanguage, setLanguage } = await import('../public/game/language.js');
const { Sound } = await import('../public/game/sounds.js');

let screen;
let highScoreStore;

beforeEach(() => {
  setLanguage('en');
  elements = {};
  keydownListeners = [];
  highScoreStore = { load: async () => [
    { name: 'ANN', score: 900, hasWon: true },
    { name: 'BOB', score: 40, hasWon: false },
  ] };
  screen = new BrowserScreen(highScoreStore);
  document.getElementById('high-scores').hidden = true;
  document.getElementById('name-form').hidden = true;
});

function pressKey(key, target = new FakeElement()) {
  const event = { key, target, preventDefault() {} };
  keydownListeners.forEach((listener) => listener(event));
}

const getButtons = () => elements.buttons.children;
const getLabels = () => getButtons().map((button) => button.textContent);

/** Lets promises that are ready run, then tells if this one has ended. */
async function hasEnded(promise) {
  const pending = Symbol('pending');
  const nextTick = new Promise((resolve) => {
    setImmediate(resolve, pending);
  });

  return (await Promise.race([promise, nextTick])) !== pending;
}

test('shows a cross to move and a cross to look on the map', () => {
  screen.waitForKey(['W', 'A', 'S', 'D', 'UP', 'LEFT', 'DOWN', 'RIGHT']);

  assert.deepEqual(
    getLabels(),
    ['W', 'A', 'S', 'D', '↑', '←', '↓', '→', 'Move', 'Look'],
  );
});

test('shows other labels in a temple', () => {
  screen.waitForKey(['advice', 'help', 'leave']);

  assert.deepEqual(getLabels(), ['(A)dvice', '(H)elp', '(L)eave']);
});

test('a button does the same thing as its key', async () => {
  const key = screen.waitForKey(['advice', 'help', 'leave']);
  getButtons()[1].click();

  assert.equal(await key, 'H');
});

test('understands letters and arrows', async () => {
  pressKey('w');
  pressKey('ArrowLeft');

  assert.equal(await screen.waitForKey(['W']), 'W');
  assert.equal(await screen.waitForKey(['A']), 'LEFT');
});

test('only C continues', async () => {
  const pause = screen.pause(1);

  for (const key of ['x', 'Enter', ' ', 'ArrowUp', 'o']) {
    pressKey(key);
  }

  assert.equal(await hasEnded(pause), false);
  pressKey('c');
  assert.equal(await hasEnded(pause), true);
});

test('the button continues too', async () => {
  const pause = screen.pause(1);
  assert.deepEqual(getLabels(), ['(C)ontinue']);
  getButtons()[0].click();

  assert.equal(await hasEnded(pause), true);
});

test('Continue never times out', async (context) => {
  context.mock.timers.enable({ apis: ['setTimeout'] });
  const pause = screen.pause(1000);
  context.mock.timers.tick(24 * 60 * 60 * 1000);

  assert.equal(await hasEnded(pause), false);
});

test('a C pressed too early does not skip the next message', async () => {
  pressKey('c');

  assert.equal(await hasEnded(screen.pause(1)), false);
});

test('O turns the sound off and on', () => {
  const button = elements['sound-button'];
  assert.equal(button.textContent, 'Sound (o)n');
  pressKey('o');
  assert.equal(button.textContent, 'Sound (o)ff');
  pressKey('O');
  assert.equal(button.textContent, 'Sound (o)n');
});

test('O is only a letter while typing a name', () => {
  const input = new FakeElement();
  input.closest = (selector) => (selector === 'form' ? input : null);
  pressKey('o', input);

  assert.equal(elements['sound-button'].textContent, 'Sound (o)n');
});

const areHighScoresShown = () => (
  !elements['high-scores'].hidden && elements.game.hidden
);
const isGameShown = () => (
  elements['high-scores'].hidden && !elements.game.hidden
);

test('I opens and closes the high scores', async () => {
  pressKey('i');
  await hasEnded(Promise.resolve());
  assert.ok(areHighScoresShown());
  assert.equal(elements['high-score-list'].children.length, 20);
  assert.equal(elements['high-score-list'].children[0].textContent, 'ANN 900*');
  assert.equal(
    elements['high-score-list'].children[1].textContent,
    'BOB 40\u00a0',
  );

  pressKey('i');
  assert.ok(isGameShown());
});

test('the buttons open and close the high scores', () => {
  elements['high-scores-button'].click();
  assert.ok(areHighScoresShown());
  elements['close-high-scores-button'].click();
  assert.ok(isGameShown());
});

test('the game ignores keys while the high scores are open', async () => {
  const pause = screen.pause();
  pressKey('i');
  pressKey('x');
  pressKey('ArrowUp');
  assert.ok(areHighScoresShown());

  // The first C closes the list, and the second one continues the game.
  pressKey('c');
  assert.ok(isGameShown());
  assert.equal(await hasEnded(pause), false);
  pressKey('c');
  assert.equal(await hasEnded(pause), true);
});

test('in a temple, I opens the high scores and H asks for help', async () => {
  const key = screen.waitForKey(['advice', 'help', 'leave']);
  pressKey('i');
  assert.ok(areHighScoresShown());
  pressKey('h');
  assert.ok(areHighScoresShown());
  pressKey('i');
  assert.ok(isGameShown());
  assert.equal(await hasEnded(key), false);

  pressKey('h');
  assert.ok(isGameShown());
  assert.equal(await key, 'H');
});

test('keeps upper and lower case in a name, but only letters', async () => {
  const name = screen.readName(5);
  elements['name-input'].value = ' Si-m0onXY';
  elements['name-form'].onsubmit({ preventDefault() {} });

  assert.equal(await name, 'Simon');
});

test('closing the high scores returns to the name being typed', () => {
  screen.readName(15);
  elements['name-input'].isFocused = false;
  elements['high-scores-button'].click();
  elements['close-high-scores-button'].click();

  assert.ok(elements['name-input'].isFocused);
});

test('says when the high scores cannot be loaded', async () => {
  highScoreStore.load = async () => {
    throw new Error('no network');
  };
  pressKey('i');
  await hasEnded(Promise.resolve());

  assert.match(elements['high-scores-error'].textContent, /could not be loaded/);
});

test('the title screen clears the previous game', () => {
  elements.days = new FakeElement();
  elements.days.textContent = 42;
  screen.drawTitleScreen();

  assert.equal(elements.days.textContent, '');
});

/** Notes what would be played, without playing it. */
function recordSounds() {
  const played = [];
  screen.soundPlayer.play = (sounds) => played.push(...sounds);
  screen.soundPlayer.stop = () => played.push('stop');
  return played;
}

test('the tune plays when the high scores open, not on the title screen', () => {
  const played = recordSounds();
  screen.showTitleScreen();
  assert.deepEqual(played, []);

  pressKey('i');
  assert.deepEqual(played, ['stop', Sound.TITLE]);

  pressKey('i');
  assert.deepEqual(played, ['stop', Sound.TITLE, 'stop']);
});

test('the wind comes back when the high scores close', () => {
  const played = recordSounds();
  screen.playSounds(Sound.CHIME, Sound.ENDLESS_WIND);
  pressKey('i');
  pressKey('i');

  assert.equal(played.at(-1), Sound.ENDLESS_WIND);
});

test('the flag changes the language and shows the other one', () => {
  const button = elements['language-button'];
  const flag = elements['language-flag'];
  assert.equal(flag.src, 'flags/quebec.svg');
  assert.equal(button['aria-label'], '(T)ranslate: Français');

  button.click();
  assert.equal(getLanguage(), 'fr');
  assert.equal(flag.src, 'flags/canada.svg');
  assert.equal(button['aria-label'], '(T)raduire: English');
  assert.equal(document.documentElement.lang, 'fr-CA');
  assert.equal(elements['days-label'].textContent, 'Jours');
  assert.equal(elements['sound-button'].textContent, 'S(o)n marche');

  button.click();
  assert.equal(getLanguage(), 'en');
  assert.equal(elements['days-label'].textContent, 'Moves');
});

test('T changes the language, except while typing a name', () => {
  pressKey('t');
  assert.equal(getLanguage(), 'fr');
  pressKey('T');
  assert.equal(getLanguage(), 'en');

  const input = new FakeElement();
  input.closest = (selector) => (selector === 'form' ? {} : null);
  pressKey('t', input);
  assert.equal(getLanguage(), 'en');
});

test('changing the language changes the buttons but not their keys', async () => {
  const key = screen.waitForKey(['advice', 'help', 'leave']);
  elements['language-button'].click();
  assert.deepEqual(getLabels(), ['(A)vis', "C(h)ercher de l'aide", "S'en a(l)ler"]);
  getButtons()[2].click();

  assert.equal(await key, 'L');
});

test('in French, O is still for the sound and C continues', async () => {
  elements['language-button'].click();
  pressKey('o');
  assert.equal(elements['sound-button'].textContent, 'S(o)n muet');
  pressKey('o');

  const pause = screen.pause();
  pressKey('c');
  assert.equal(await hasEnded(pause), true);
});

test('changing the language tells the game, except on the title screen', async () => {
  let changeCount = 0;
  screen.onLanguageChange = () => { changeCount += 1; };
  screen.drawTitleScreen = () => screen.showTitleMessage();

  const title = screen.showTitleScreen();
  elements['language-button'].click();
  assert.equal(elements.message.textContent, 'Merlin Programs\nprésente');
  assert.equal(changeCount, 0);

  pressKey('c');
  await title;
  elements['language-button'].click();
  assert.equal(changeCount, 1);
});

test('remembers the language, or else uses the browser language', (context) => {
  const saved = {};
  const define = (name, value) => {
    const original = Object.getOwnPropertyDescriptor(globalThis, name);
    Object.defineProperty(globalThis, name, { value, configurable: true });
    context.after(() => (
      original
        ? Object.defineProperty(globalThis, name, original)
        : delete globalThis[name]
    ));
  };

  define('localStorage', {
    getItem: (key) => saved[key] ?? null,
    setItem: (key, value) => { saved[key] = value; },
  });
  define('navigator', { languages: ['fr-CA', 'en'] });

  useSavedLanguage();
  assert.equal(getLanguage(), 'fr');
  elements['language-button'].click();
  useSavedLanguage();
  assert.equal(getLanguage(), 'en');
});

test('keeps accents in a name', async () => {
  const name = screen.readName(15);
  elements['name-input'].value = 'Fe\u0301lix 2';
  elements['name-form'].onsubmit({ preventDefault() {} });

  assert.equal(await name, 'Félix');
});

test('a key pressed too early does not skip the title screen', async () => {
  screen.drawTitleScreen = () => {};
  pressKey('c');

  assert.equal(await hasEnded(screen.showTitleScreen()), false);
});

/**
 * Gives the texts of data/strings.json in the current language.
 *
 * In that file:
 *   *stars*              surround the titles and names shown in another colour
 *   {name}               is replaced by a value
 *   {days:day|days}      is the singular or the plural, depending on a number
 *   (A)dvice             means that the A key makes this choice. The keys are the
 *                        same in every language
 */

import { loadDataFile } from './dataFile.js';

export const STRINGS = await loadDataFile('strings.json');
export const LANGUAGES = Object.keys(STRINGS);

let currentLanguage = LANGUAGES[0];

export function getLanguage() {
  return currentLanguage;
}

export function setLanguage(language) {
  currentLanguage = language;
}

/** The language that the player can switch to. */
export function getNextLanguage() {
  const index = LANGUAGES.indexOf(currentLanguage);
  return LANGUAGES[(index + 1) % LANGUAGES.length];
}

/**
 * Finds the first language that the game knows. "fr-CA" matches "fr".
 * @param {string[]} preferences language codes, the preferred ones first
 */
export function findLanguage(preferences) {
  const known = preferences
    .map((code) => code?.toLowerCase().split('-')[0])
    .find((code) => LANGUAGES.includes(code));

  return known ?? LANGUAGES[0];
}

/** Returns a text. Example: getText('screen.score') */
export function getText(path) {
  return path
    .split('.')
    .reduce((texts, key) => texts[key], STRINGS[currentLanguage]);
}

/** Replaces what is between braces. A value can be a function. */
function fillText(text, values) {
  const getValue = (name) => (
    typeof values[name] === 'function' ? values[name]() : values[name]
  );

  return text
    .replace(/\{(\w+):([^|}]*)\|([^}]*)\}/g, (match, name, singular, plural) => {
      const rules = new Intl.PluralRules(currentLanguage);
      return rules.select(getValue(name)) === 'one' ? singular : plural;
    })
    .replace(/\{(\w+)\}/g, (match, name) => getValue(name));
}

/**
 * Returns the lines of a message, as functions that give their text. This way,
 * a message already on screen can be shown again in another language.
 */
export function createLines(messageName, values = {}) {
  const path = `messages.${messageName}`;

  return getText(path).map((unused, index) => (
    () => fillText(getText(path)[index], values)
  ));
}

/** Returns the key between parentheses. Example: "(A)dvice" gives "A" */
export function findKey(label) {
  return /\((.)\)/.exec(label)[1].toUpperCase();
}

/** Returns the key of a choice. The other keys, such as W, stay the same. */
export function getChoiceKey(choice) {
  const label = getText('choices')[choice];
  return label ? findKey(label) : choice;
}

/**
 * Cuts a message into parts, to show the names in another colour.
 * Example: "This is the *Yangtze Temple*." becomes
 *   { text: 'This is the ', isName: false }
 *   { text: 'Yangtze Temple', isName: true }
 *   { text: '.', isName: false }
 */
export function splitNames(message) {
  return message
    .split('*')
    .map((text, index) => ({
      text,
      // split() puts the names at the odd positions.
      isName: index % 2 === 1,
    }))
    .filter(({ text }) => text !== '');
}

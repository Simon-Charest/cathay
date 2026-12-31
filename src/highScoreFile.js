import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MAX_NAME_LENGTH } from '../public/game/constants.js';
import { insertHighScore, rankHighScores } from '../public/game/highScoreList.js';

const DEFAULT_FILE_PATH = fileURLToPath(
  new URL('../data/high_score.txt', import.meta.url),
);

// One entry per line: the score, a space, then the name. Example: "9450 ANN"
const ENTRY_PATTERN = /^(\d{1,7})(?: (.*))?$/;

/** Reads and writes the high score list as a text file. */
export class HighScoreFile {
  constructor(filePath = DEFAULT_FILE_PATH) {
    this.filePath = filePath;
  }

  /** Returns the saved scores, best first. Unreadable lines are ignored. */
  load() {
    // The file does not exist until the first high score is saved.
    if (!fs.existsSync(this.filePath)) {
      return [];
    }

    const text = fs.readFileSync(this.filePath, 'utf8');
    const entries = [];

    for (const line of text.split(/\r?\n/)) {
      const match = ENTRY_PATTERN.exec(line.trim());

      if (match) {
        const score = Number(match[1]);
        const name = (match[2] ?? '').trim().slice(0, MAX_NAME_LENGTH);
        entries.push({ name, score });
      }
    }

    return rankHighScores(entries);
  }

  /**
   * Adds an entry to the file and returns the new list.
   * Nothing here is asynchronous, so two players finishing at the same moment
   * cannot overwrite each other's score.
   */
  add(entry) {
    const highScores = insertHighScore(this.load(), entry);
    const lines = highScores.map(({ name, score }) => `${score} ${name}`.trim());

    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    fs.writeFileSync(this.filePath, `${lines.join('\n')}\n`, 'utf8');

    return highScores;
  }
}

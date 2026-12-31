import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, test } from 'node:test';

import { insertHighScore, isHighScore } from '../public/game/highScoreList.js';
import { HighScoreFile } from '../src/highScoreFile.js';

const createEntries = (...scores) => (
  scores.map((score) => ({ name: 'A', score }))
);
const getScores = (entries) => entries.map(({ score }) => score);

describe('high score list', () => {
  test('accepts any score above zero while there is room', () => {
    assert.equal(isHighScore([], 1), true);
    assert.equal(isHighScore([], 0), false);
    assert.equal(isHighScore([], -50), false);
  });

  test('only accepts better scores once full', () => {
    const highScores = createEntries(50, 40, 30, 20, 10);

    assert.equal(isHighScore(highScores, 10), false);
    assert.equal(isHighScore(highScores, 11), true);
  });

  test('keeps the five best scores in order', () => {
    const highScores = createEntries(50, 40, 30, 20, 10);
    const result = insertHighScore(highScores, { name: 'B', score: 35 });

    assert.deepEqual(getScores(result), [50, 40, 35, 30, 20]);
  });
});

describe('high score file', () => {
  let folder;
  let filePath;

  // Never use the real file in data/.
  beforeEach(() => {
    folder = fs.mkdtempSync(path.join(os.tmpdir(), 'cathay-test-'));
    filePath = path.join(folder, 'data', 'high_score.txt');
  });

  afterEach(() => {
    fs.rmSync(folder, { recursive: true });
  });

  test('is empty before the first score', () => {
    assert.deepEqual(new HighScoreFile(filePath).load(), []);
  });

  test('saves scores and reads them again', () => {
    new HighScoreFile(filePath).add({ name: 'ANN', score: 900, hasWon: true });
    new HighScoreFile(filePath).add({ name: '', score: 950, hasWon: true });
    new HighScoreFile(filePath).add({ name: 'BOB', score: 40, hasWon: false });

    assert.equal(fs.readFileSync(filePath, 'utf8'), '950*\n900* ANN\n40 BOB\n');
    assert.deepEqual(new HighScoreFile(filePath).load(), [
      { name: '', score: 950, hasWon: true },
      { name: 'ANN', score: 900, hasWon: true },
      { name: 'BOB', score: 40, hasWon: false },
    ]);
  });

  test('ignores lines it cannot read', () => {
    fs.mkdirSync(path.dirname(filePath));
    fs.writeFileSync(filePath, 'nonsense\r\n\r\n42 BOB\r\n');

    assert.deepEqual(new HighScoreFile(filePath).load(), [
      { name: 'BOB', score: 42, hasWon: false },
    ]);
  });
});

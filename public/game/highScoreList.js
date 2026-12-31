import { HIGH_SCORE_COUNT } from './constants.js';

/** Checks whether a score deserves a place in the list. */
export function isHighScore(highScores, score) {
  // Empty places in the list count as a score of zero.
  const lowestEntry = highScores[HIGH_SCORE_COUNT - 1];
  const scoreToBeat = lowestEntry ? lowestEntry.score : 0;

  return score > scoreToBeat;
}

/** Returns the entries sorted best first, without the ones that don't fit. */
export function rankHighScores(entries) {
  return [...entries]
    .sort((first, second) => second.score - first.score)
    .slice(0, HIGH_SCORE_COUNT);
}

/** Returns a new list that includes the entry, if its score is high enough. */
export function insertHighScore(highScores, entry) {
  return rankHighScores([...highScores, entry]);
}

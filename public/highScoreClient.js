import { insertHighScore } from './game/highScoreList.js';

const HIGH_SCORES_URL = '/api/high-scores';
const STORAGE_KEY = 'cathay-high-scores';

/**
 * Keeps the high scores on the server, shared by all players.
 *
 * When the site is hosted without src/server.js (plain files only), the scores
 * are kept in the player's own browser instead.
 */
export class HighScoreClient {
  constructor() {
    this.hasServer = true;
  }

  async load() {
    const response = await fetch(HIGH_SCORES_URL);
    const contentType = response.headers.get('Content-Type') ?? '';
    const isJson = contentType.startsWith('application/json');

    // A server error may be temporary. Any other answer that is not JSON comes
    // from a host that only knows how to send files.
    this.hasServer = isJson || response.status >= 500;

    if (!this.hasServer) {
      return this.loadFromBrowser();
    }

    return this.readResponse(response);
  }

  async add(entry) {
    if (!this.hasServer) {
      const highScores = insertHighScore(this.loadFromBrowser(), entry);
      localStorage.setItem(STORAGE_KEY, JSON.stringify(highScores));
      return highScores;
    }

    const response = await fetch(HIGH_SCORES_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    });

    return this.readResponse(response);
  }

  async readResponse(response) {
    if (!response.ok) {
      throw new Error(`The server answered with status ${response.status}`);
    }

    return response.json();
  }

  loadFromBrowser() {
    return JSON.parse(localStorage.getItem(STORAGE_KEY) ?? '[]');
  }
}

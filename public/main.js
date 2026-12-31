import { BrowserScreen } from './browserScreen.js';
import { Game } from './game/game.js';
import { HighScoreClient } from './highScoreClient.js';

const highScoreClient = new HighScoreClient();
const screen = new BrowserScreen(highScoreClient);
const game = new Game(screen, highScoreClient);

await game.run();

import { Game } from '../public/game/game.js';
import { HighScoreFile } from './highScoreFile.js';
import { Terminal } from './terminal.js';

async function main() {
  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error('CATHAY must be run in an interactive terminal.');
    process.exitCode = 1;
    return;
  }

  const terminal = new Terminal();
  const game = new Game(terminal, new HighScoreFile());

  terminal.open();

  try {
    await game.run();
  } finally {
    // Give the terminal back in a normal state if something goes wrong.
    terminal.close();
  }
}

await main();

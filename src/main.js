import { Game } from '../public/game/game.js';
import { findLanguage, getText, setLanguage } from '../public/game/language.js';
import { HighScoreFile } from './highScoreFile.js';
import { Terminal } from './terminal.js';

async function main() {
  // "npm start -- fr" chooses a language. Otherwise, use the computer's.
  const computerLanguage = Intl.DateTimeFormat().resolvedOptions().locale;
  setLanguage(findLanguage([process.argv[2], computerLanguage]));

  if (!process.stdin.isTTY || !process.stdout.isTTY) {
    console.error(getText('terminal.notInteractive'));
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

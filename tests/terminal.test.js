import assert from 'node:assert/strict';
import { PassThrough } from 'node:stream';
import { test } from 'node:test';

import { NAMES } from '../public/game/names.js';
import { Terminal } from '../src/terminal.js';

function openTerminal() {
  const input = new PassThrough();
  const output = new PassThrough();
  input.setRawMode = () => {};
  output.resume();

  const terminal = new Terminal(input, output);
  terminal.open();
  return { terminal, input };
}

const keys = [
  ['w', 'W'],
  ['\x1b[A', 'UP'],
  ['\x1b[B', 'DOWN'],
  ['\x1b[C', 'RIGHT'],
  ['\x1b[D', 'LEFT'],
  ['\r', 'ENTER'],
  ['\x7f', 'BACKSPACE'],
];

for (const [bytes, name] of keys) {
  test(`understands the ${name} key`, async () => {
    const { terminal, input } = openTerminal();
    input.write(bytes);

    assert.equal(await terminal.waitForKey(), name);
    terminal.close();
  });
}

test('reads a name made of letters only', async () => {
  const { terminal, input } = openTerminal();
  const name = terminal.readName(4, () => {});
  input.write('B1o');
  input.write('\x1b[A');
  input.write('x\x7fbByy\r');

  assert.equal(await name, 'BobB');
  terminal.close();
});

test('shows names in bold', () => {
  const line = new Terminal().highlightNames(`This is the *${NAMES.temples[0]} Temple*`);

  assert.equal(line, `This is the \x1b[1m${NAMES.temples[0]} Temple\x1b[0m`);
});

test('marks the scores of won games with a star', (context) => {
  const write = context.mock.method(process.stdout, 'write', () => true);
  new Terminal().drawHighScores([
    { name: 'ANN', score: 900, hasWon: true },
    { name: 'BOB', score: 40, hasWon: false },
  ]);
  const output = write.mock.calls.map((call) => call.arguments[0]).join('');
  write.mock.restore();

  assert.match(output, /ANN\.+900\*/);
  assert.match(output, /BOB\.+40(?!\*)/);
});

test('fits the whole high score list in a 66 x 24 window', (context) => {
  const entry = { name: 'ABCDEFGHIJKLMNO', score: 99999, hasWon: true };
  const write = context.mock.method(process.stdout, 'write', () => true);
  new Terminal().drawHighScores(Array(20).fill(entry));
  const output = write.mock.calls.map((call) => call.arguments[0]).join('');
  write.mock.restore();

  const lines = output.replace(/\x1b\[[0-9;?]*[A-Za-z]/g, '').split('\r\n');
  assert.equal(output.match(/99999\*/g).length, 20);
  assert.ok(lines.length <= 24);
  assert.ok(lines.every((line) => line.length <= 66));
});

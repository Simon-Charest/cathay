import assert from 'node:assert/strict';
import http from 'node:http';
import { after, before, beforeEach, describe, test } from 'node:test';

import { insertHighScore } from '../public/game/highScoreList.js';
import { createServer } from '../src/server.js';

describe('web server', () => {
  // Stands in for HighScoreFile, so that no file is written.
  const highScoreFile = {
    entries: [],
    load() {
      return this.entries;
    },
    add(entry) {
      this.entries = insertHighScore(this.entries, entry);
      return this.entries;
    },
  };

  let server;
  let port;

  before(async () => {
    server = createServer(highScoreFile);
    await new Promise((resolve) => {
      server.listen(0, '127.0.0.1', resolve);
    });
    port = server.address().port;
  });

  after(() => {
    server.close();
  });

  beforeEach(() => {
    highScoreFile.entries = [];
  });

  // fetch() would tidy up addresses such as "/../", so use http instead.
  function send(path, { method = 'GET', headers = {}, body } = {}) {
    return new Promise((resolve, reject) => {
      const options = { host: '127.0.0.1', port, path, method, headers, agent: false };
      const request = http.request(options, async (response) => {
        let text = '';

        for await (const chunk of response) {
          text += chunk;
        }

        resolve({ status: response.statusCode, text });
      });

      request.on('error', reject);
      request.end(body);
    });
  }

  const postScore = (entry, contentType = 'application/json') => (
    send('/api/high-scores', {
      method: 'POST',
      headers: { 'Content-Type': contentType },
      body: JSON.stringify(entry),
    })
  );

  for (const path of ['/', '/main.js', '/style.css', '/game/game.js', '/data/names.json', '/data/strings.json', '/flags/quebec.svg']) {
    test(`sends ${path}`, async () => {
      assert.equal((await send(path)).status, 200);
    });
  }

  const forbiddenPaths = [
    '/../package.json',
    '/..%2fsrc%2fserver.js',
    '/..%5csrc%5cserver.js',
    '/missing.js',
    '/data/high_score.txt',
    '/data/CATHAY.txt',
    '/data/../package.json',
    '/game',
  ];

  for (const path of forbiddenPaths) {
    test(`does not send ${path}`, async () => {
      assert.equal((await send(path)).status, 404);
    });
  }

  test('saves a score and sends the list back', async () => {
    const posted = await postScore({ name: 'Ann', score: 900, hasWon: true });
    const loaded = await send('/api/high-scores');

    assert.equal(posted.status, 200);
    assert.deepEqual(JSON.parse(loaded.text), [
      { name: 'Ann', score: 900, hasWon: true },
    ]);
  });

  const invalidEntries = [
    null,
    {},
    { name: 'Ann2', score: 5 },
    { name: '<B>', score: 5 },
    { name: 'A\nB', score: 5 },
    { name: 'ABCDEFGHIJKLMNOP', score: 5 },
    { name: 'ANN', score: 0 },
    { name: 'ANN', score: 1.5 },
    { name: 'ANN', score: '5' },
    { name: 'ANN', score: 100000 },
    { name: 'ANN', score: 5, hasWon: 'yes' },
  ];

  for (const entry of invalidEntries) {
    test(`refuses the score ${JSON.stringify(entry)}`, async () => {
      assert.equal((await postScore(entry)).status, 400);
      assert.deepEqual(highScoreFile.entries, []);
    });
  }

  test('refuses other kinds of requests', async () => {
    const entry = { name: 'ANN', score: 5 };

    assert.equal((await postScore(entry, 'text/plain')).status, 415);
    assert.equal((await postScore('X'.repeat(2000))).status, 413);
    assert.equal((await send('/', { method: 'POST' })).status, 405);
  });
});

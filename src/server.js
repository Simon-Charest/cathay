// Web server: sends the files in public/ and keeps the shared high scores.
//
// Settings (environment variables):
//   PORT  port to listen on (default: 3000)
//   HOST  address to listen on (default: 127.0.0.1, this computer only)
//   HIGH_SCORE_FILE  where to keep the scores (default: data/high_score.txt)

import fs from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { MAX_NAME_LENGTH, NAME_LETTER } from '../public/game/constants.js';
import { HighScoreFile } from './highScoreFile.js';

const PORT = Number(process.env.PORT ?? 3000);
const HOST = process.env.HOST ?? '127.0.0.1';

const PUBLIC_FOLDER = fileURLToPath(new URL('../public', import.meta.url));
const DATA_FOLDER = fileURLToPath(new URL('../data', import.meta.url));
// The only files of data/ that browsers may read.
const PUBLIC_DATA_URLS = ['/data/names.json', '/data/strings.json'];
const HIGH_SCORES_URL = '/api/high-scores';

const MAX_BODY_BYTES = 1000;
// More than a real game can reach.
const MAX_SCORE = 99999;

const CONTENT_TYPES = {
  '.css': 'text/css; charset=utf-8',
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
};

const COMMON_HEADERS = {
  'Cache-Control': 'no-cache',
  'Content-Security-Policy': "default-src 'self'; img-src 'self' data:",
  'X-Content-Type-Options': 'nosniff',
};

/** An error whose status code is sent to the browser. */
class HttpError extends Error {
  constructor(statusCode, message) {
    super(message);
    this.statusCode = statusCode;
  }
}

function send(response, statusCode, contentType, body) {
  response.writeHead(statusCode, {
    ...COMMON_HEADERS,
    'Content-Type': contentType,
    'Content-Length': Buffer.byteLength(body),
  });
  response.end(body);
}

function sendJson(response, statusCode, value) {
  const contentType = 'application/json; charset=utf-8';
  send(response, statusCode, contentType, JSON.stringify(value));
}

// --- High scores ------------------------------------------------------------

async function readBody(request) {
  const chunks = [];
  let byteCount = 0;

  for await (const chunk of request) {
    byteCount += chunk.length;

    if (byteCount > MAX_BODY_BYTES) {
      throw new HttpError(413, 'Request too large');
    }

    chunks.push(chunk);
  }

  return Buffer.concat(chunks).toString('utf8');
}

/** Reads a high score sent by a browser, and refuses anything unexpected. */
async function readHighScoreEntry(request) {
  const contentType = request.headers['content-type'] ?? '';

  if (!contentType.startsWith('application/json')) {
    throw new HttpError(415, 'Expected JSON');
  }

  const body = await readBody(request);
  let entry;

  try {
    entry = JSON.parse(body);
  } catch {
    throw new HttpError(400, 'Invalid JSON');
  }

  const name = entry?.name;
  const score = entry?.score;
  const hasWon = entry?.hasWon ?? false;

  const isNameValid =
    typeof name === 'string' &&
    name.length <= MAX_NAME_LENGTH &&
    [...name].every((letter) => NAME_LETTER.test(letter));
  const isScoreValid =
    Number.isInteger(score) && score > 0 && score <= MAX_SCORE;

  if (!isNameValid || !isScoreValid || typeof hasWon !== 'boolean') {
    throw new HttpError(400, 'Invalid high score');
  }

  return { name, score, hasWon };
}

async function handleHighScores(request, response, highScoreFile) {
  if (request.method === 'GET') {
    sendJson(response, 200, highScoreFile.load());
  } else if (request.method === 'POST') {
    const entry = await readHighScoreEntry(request);
    sendJson(response, 200, highScoreFile.add(entry));
  } else {
    throw new HttpError(405, 'Method not allowed');
  }
}

// --- Files ------------------------------------------------------------------

async function handleFile(request, response, urlPath) {
  if (request.method !== 'GET' && request.method !== 'HEAD') {
    throw new HttpError(405, 'Method not allowed');
  }

  const relativePath = urlPath === '/' ? 'index.html' : urlPath.slice(1);
  const isDataFile = PUBLIC_DATA_URLS.includes(urlPath);
  const filePath = isDataFile
    ? path.join(DATA_FOLDER, path.basename(urlPath))
    : path.resolve(PUBLIC_FOLDER, relativePath);
  const contentType = CONTENT_TYPES[path.extname(filePath)];
  const isInsidePublicFolder = filePath.startsWith(PUBLIC_FOLDER + path.sep);

  if ((!isInsidePublicFolder && !isDataFile) || !contentType) {
    throw new HttpError(404, 'Not found');
  }

  let content;

  try {
    content = await fs.readFile(filePath);
  } catch {
    throw new HttpError(404, 'Not found');
  }

  send(response, 200, contentType, content);
}

// --- Server -----------------------------------------------------------------

function getUrlPath(request) {
  try {
    return decodeURIComponent(request.url.split('?')[0]);
  } catch {
    throw new HttpError(400, 'Invalid address');
  }
}

export function createServer(highScoreFile = new HighScoreFile()) {
  return http.createServer(async (request, response) => {
    try {
      const urlPath = getUrlPath(request);

      if (urlPath === HIGH_SCORES_URL) {
        await handleHighScores(request, response, highScoreFile);
      } else {
        await handleFile(request, response, urlPath);
      }
    } catch (error) {
      const isExpected = error instanceof HttpError;

      if (!isExpected) {
        console.error(error);
      }

      sendJson(response, isExpected ? error.statusCode : 500, {
        error: isExpected ? error.message : 'Server error',
      });
    }
  });
}

// Start only when run directly, not when imported by another file.
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const highScoreFile = new HighScoreFile(process.env.HIGH_SCORE_FILE);

  createServer(highScoreFile).listen(PORT, HOST, () => {
    console.log(`Cathay is running at http://${HOST}:${PORT}`);
  });
}

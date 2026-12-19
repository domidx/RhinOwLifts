// Serves dist/ under /rhinowlifts/, the way a GitHub Pages project site does.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';

const BASE = '/rhinowlifts/';
const TYPES = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.webmanifest': 'application/manifest+json',
};

createServer(async (req, res) => {
  const path = new URL(req.url, 'http://localhost').pathname;
  if (!path.startsWith(BASE)) return res.writeHead(404).end();
  const file = normalize(path.slice(BASE.length) || 'index.html');
  if (file.startsWith('..')) return res.writeHead(404).end();
  try {
    let body = await readFile(join(process.env.DIST_DIR ?? 'dist', file));
    // Lets the end-to-end test simulate a new deployment.
    if (file === 'sw.js' && process.env.SW_MARKER_FILE) {
      body += await readFile(process.env.SW_MARKER_FILE, 'utf8').catch(() => '');
    }
    res.writeHead(200, {
      'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
      'cache-control': 'no-cache',
    });
    res.end(body);
  } catch {
    res.writeHead(404).end();
  }
}).listen(4173);

// Performance budget (spec section 12): the JavaScript needed at start-up is at most 300 KB gzipped.
// Reads dist/index.html, follows its script tags and modulepreload links, and sums their gzipped size.
import { readFileSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { join } from 'node:path';

const dir = process.argv[2] ?? 'dist';
const BUDGET = 300 * 1024;
const html = readFileSync(join(dir, 'index.html'), 'utf8');
const files = new Set([...html.matchAll(/(?:src|href)="\.\/(assets\/[^"]+\.js)"/g)].map((m) => m[1]));
let total = 0;
for (const f of files) {
  const size = gzipSync(readFileSync(join(dir, f))).length;
  total += size;
  console.log(`${f}: ${(size / 1024).toFixed(1)} KB gzipped`);
}
console.log(`Initial JavaScript: ${(total / 1024).toFixed(1)} KB gzipped (budget ${BUDGET / 1024} KB)`);
if (files.size === 0 || total > BUDGET) {
  console.error('Over budget, or no scripts found.');
  process.exit(1);
}

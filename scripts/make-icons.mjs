// Builds every icon from assets/logo.png (the logo with its background flattened; assets/logo.jpg is the original): node scripts/make-icons.mjs
import { Buffer } from 'node:buffer';
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from '@playwright/test';

const BG = '#4f051a'; // the logo's own background, so padding is seamless
const logo = `data:image/png;base64,${readFileSync('assets/logo.png').toString('base64')}`;

// scale = share of the icon the logo covers. The maskable icon keeps the logo inside the 80% safe circle.
const ICONS = [
  ['icon-192', 192, 0.9],
  ['icon-512', 512, 0.9],
  ['maskable-512', 512, 0.62],
  ['apple-touch-icon', 180, 0.9],
  ['favicon-32', 32, 1],
  ['favicon-16', 16, 1],
  ['favicon-48', 48, 1],
];

const browser = await chromium.launch();
const page = await browser.newPage({ deviceScaleFactor: 1 });
const png = {};
for (const [name, size, scale] of ICONS) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0;width:${size}px;height:${size}px;background:${BG};display:flex;align-items:center;justify-content:center"><img src="${logo}" style="width:${size * scale}px;height:${size * scale}px"></body>`,
  );
  await page.locator('img').evaluate((img) => img.decode());
  png[name] = await page.screenshot({ type: 'png' });
  if (!name.startsWith('favicon-16') && !name.startsWith('favicon-48')) writeFileSync(`public/icons/${name}.png`, png[name]);
}
await browser.close();

// favicon.ico with 16, 32 and 48 px PNG images
const parts = [png['favicon-16'], png['favicon-32'], png['favicon-48']];
const sizes = [16, 32, 48];
const head = Buffer.alloc(6 + 16 * parts.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(parts.length, 4);
let offset = head.length;
parts.forEach((data, i) => {
  const at = 6 + i * 16;
  head[at] = sizes[i];
  head[at + 1] = sizes[i];
  head.writeUInt16LE(1, at + 4);
  head.writeUInt16LE(32, at + 6);
  head.writeUInt32LE(data.length, at + 8);
  head.writeUInt32LE(offset, at + 12);
  offset += data.length;
});
writeFileSync('public/favicon.ico', Buffer.concat([head, ...parts]));
console.log('icons written');

// Placeholder icons (plain burgundy with an "R") until there is a logo.
import { chromium } from '@playwright/test';

const browser = await chromium.launch();
const page = await browser.newPage();
for (const [name, size, scale] of [
  ['icon-192', 192, 0.6],
  ['icon-512', 512, 0.6],
  ['maskable-512', 512, 0.45],
  ['apple-touch-icon', 180, 0.6],
]) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<body style="margin:0;background:#800020;color:#fff;display:flex;align-items:center;justify-content:center;width:${size}px;height:${size}px;font:700 ${size * scale}px system-ui,sans-serif">R</body>`,
  );
  await page.screenshot({ path: `public/icons/${name}.png` });
}
await browser.close();

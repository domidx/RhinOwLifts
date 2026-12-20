import { readFileSync } from 'node:fs';
import preact from '@preact/preset-vite';
import { defineConfig, type Plugin } from 'vite';
import { VitePWA } from 'vite-plugin-pwa';

const { version } = JSON.parse(readFileSync('./package.json', 'utf8')) as { version: string };

// Build only: the dev server needs inline scripts and a websocket. Google origins are added with sign-in.
const csp = (): Plugin => ({
  name: 'csp',
  apply: 'build',
  transformIndexHtml: () => [
    {
      tag: 'meta',
      injectTo: 'head-prepend',
      attrs: {
        'http-equiv': 'Content-Security-Policy',
        content:
          "default-src 'self'; script-src 'self' https://accounts.google.com/gsi/client; " +
          "style-src 'self' https://accounts.google.com/gsi/style; img-src 'self' data:; " +
          "connect-src 'self' https://www.googleapis.com https://accounts.google.com; " +
          "frame-src https://accounts.google.com; object-src 'none'; base-uri 'none'; form-action 'none'",
      },
    },
  ],
});

export default defineConfig({
  base: './',
  define: { __APP_VERSION__: JSON.stringify(version) },
  plugins: [
    preact(),
    csp(),
    VitePWA({
      registerType: 'prompt',
      injectRegister: false,
      includeAssets: ['icons/*.png', 'favicon.ico'],
      manifest: {
        name: 'RhinOwLifts',
        short_name: 'RhinOwLifts',
        description: 'Plan your training and run it at the gym.',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        theme_color: '#800020',
        background_color: '#4f051a',
        shortcuts: [
          {
            name: "Today's workout",
            short_name: 'Today',
            url: './#/today',
            icons: [{ src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' }],
          },
        ],
        icons: [
          { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: { globPatterns: ['**/*.{js,css,html,png,webmanifest}'] },
    }),
  ],
});

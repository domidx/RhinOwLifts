import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  workers: 1,
  use: { ...devices['Pixel 7'], baseURL: 'http://localhost:4173/rhinowlifts/' },
  webServer: {
    command: 'DIST_DIR=dist-e2e SW_MARKER_FILE=test-results-sw-marker node scripts/serve-subpath.mjs',
    url: 'http://localhost:4173/rhinowlifts/',
    reuseExistingServer: false,
  },
});

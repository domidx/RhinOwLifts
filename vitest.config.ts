import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/{domain,storage,sync,ui}/**/*.test.ts'],
    coverage: {
      include: ['src/domain/**/*.ts'],
      exclude: ['src/domain/generated/**', 'src/domain/types.ts'],
      thresholds: { lines: 80 },
    },
  },
});

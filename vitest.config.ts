import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/unit/**/*.test.{ts,tsx}'],
    environment: 'node',
    coverage: {
      provider: 'v8',
      include: ['src/engine/**/*.ts', 'src/renderer/**/*.ts', 'src/extension/storage/**/*.ts'],
      exclude: ['src/engine/types.ts', 'src/engine/index.ts', 'src/renderer/types.ts'],
      reporter: ['text', 'json-summary'],
    },
  },
});

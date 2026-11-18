import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts', 'api/test/**/*.test.ts'],
    environment: 'node',
  },
});

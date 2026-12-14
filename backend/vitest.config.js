import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    include: ['test/**/*.test.js'],
    testTimeout: 30000,
    hookTimeout: 30000,
    // Test berjalan berurutan terhadap satu DB asli (hindari resiko saling ganggu).
    fileParallelism: false,
    globalSetup: ['./test/global-setup.js'],
    pool: 'forks',
    poolOptions: { forks: { singleFork: true } },
  },
});

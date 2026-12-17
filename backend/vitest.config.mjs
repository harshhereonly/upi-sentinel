import { defineConfig } from 'vitest/config';

// Vitest instead of Jest: Jest's VM sandbox breaks the MongoDB 7 driver handshake with MongoDB 9 servers.
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    setupFiles: ['./tests/setupEnv.js'],
    include: ['tests/**/*.test.js'],
    pool: 'forks',
    fileParallelism: false, // integration suites share one test database
    testTimeout: 30000,
    hookTimeout: 30000,
  },
});

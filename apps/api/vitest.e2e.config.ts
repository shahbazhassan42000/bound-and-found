import { defineConfig } from 'vitest/config';
import unit from './vitest.config.js';

export default defineConfig({
  test: {
    include: ['test/e2e/**/*.e2e.ts'],
    globalSetup: './test/e2e/setup.ts',
    // For the pure helpers the tests borrow from src. The app under test is a
    // separate process with settings of its own.
    env: unit.test?.env,
    testTimeout: 90_000,
    hookTimeout: 60_000,
  },
});

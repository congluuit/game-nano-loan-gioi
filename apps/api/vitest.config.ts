// Test chạy trong Node: player-core.test.ts thuần, player-actor.test.ts dựng workerd qua createTestHarness của wrangler.
import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    testTimeout: 30_000,
    hookTimeout: 60_000
  }
});

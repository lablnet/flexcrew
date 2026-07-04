import { defineConfig } from 'vitest/config';

/** Integration tests talk to the local Supabase stack (`pnpm supabase:start`) and, for the sandbox, Docker. */
export default defineConfig({
  test: {
    include: ['tests/integration/**/*.test.ts'],
    environment: 'node',
    testTimeout: 90_000,
    hookTimeout: 90_000,
    fileParallelism: false,
    setupFiles: ['dotenv/config'],
  },
});

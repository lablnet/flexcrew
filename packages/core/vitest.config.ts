import { defineConfig } from 'vitest/config';

// No developer's own Git settings (commit signing, hooks, identity) may change what a test does:
// the tests that make commits give their own identity.
const noGitConfig = process.platform === 'win32' ? 'NUL' : '/dev/null';

// Starting a process (git, a shell) and touching files cost many times more on Windows, where a virus scanner
// checks each one, so tests that make real repositories pass the default 5 seconds there under load.
const testTimeout = process.platform === 'win32' ? 20_000 : 5_000;

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout,
    env: { GIT_CONFIG_GLOBAL: noGitConfig, GIT_CONFIG_SYSTEM: noGitConfig, GIT_CONFIG_NOSYSTEM: '1' },
  },
});

import { defineConfig } from 'vitest/config';

// No developer's own Git settings (commit signing, hooks, identity) may change what a test does:
// the tests that make commits give their own identity.
const noGitConfig = process.platform === 'win32' ? 'NUL' : '/dev/null';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    env: { GIT_CONFIG_GLOBAL: noGitConfig, GIT_CONFIG_SYSTEM: noGitConfig, GIT_CONFIG_NOSYSTEM: '1' },
  },
});

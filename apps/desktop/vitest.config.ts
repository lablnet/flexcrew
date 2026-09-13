/**
 * Unit tests that live beside desktop source (`src/**\/*.test.ts`). They run with core's Vitest
 * (`pnpm --filter @flexcrew/desktop test:unit`); the `tests/` folder uses `node --test` instead.
 * A plain object keeps this file free of a `vitest` import, which desktop does not install.
 */
// No developer's own Git settings (commit signing, hooks, identity) may change what a test does.
const noGitConfig = process.platform === 'win32' ? 'NUL' : '/dev/null';

export default {
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
    env: { GIT_CONFIG_GLOBAL: noGitConfig, GIT_CONFIG_SYSTEM: noGitConfig, GIT_CONFIG_NOSYSTEM: '1' },
  },
};

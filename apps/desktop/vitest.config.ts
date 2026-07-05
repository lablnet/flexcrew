/**
 * Unit tests that live beside desktop source (`src/**\/*.test.ts`). They run with core's Vitest
 * (`pnpm --filter @flexcrew/desktop test:unit`); the `tests/` folder uses `node --test` instead.
 * A plain object keeps this file free of a `vitest` import, which desktop does not install.
 */
export default {
  test: { include: ['src/**/*.test.ts'], environment: 'node' },
};

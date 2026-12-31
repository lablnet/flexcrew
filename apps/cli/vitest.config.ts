/**
 * Runs with core's Vitest (`pnpm --filter flexcrew test`). A plain object keeps this file free of a
 * `vitest` import, which the CLI does not install.
 */
export default { test: { include: ['tests/**/*.test.ts'], environment: 'node' } };

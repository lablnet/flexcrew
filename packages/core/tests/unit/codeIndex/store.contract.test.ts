import { describe, it } from 'vitest';
import { MemoryStore } from './memoryStore.js';
import { storeContract } from './storeContract.js';

// The SQLite store runs the same cases in Electron: scripts/code-index-sqlite-check.ts.
describe('store contract (in memory)', () => {
  for (const contractCase of storeContract(() => new MemoryStore())) it(contractCase.name, contractCase.run);
});

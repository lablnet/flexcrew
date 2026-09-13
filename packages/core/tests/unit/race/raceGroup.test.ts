import { describe, expect, it } from 'vitest';

describe('RaceStore results from disk', () => {
  it('drops a race whose saved results are not numbers', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { RaceStore } = await import('../../../src/services/race/raceGroup.js');
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fc-race-'));
    try {
      const file = path.join(dir, 'races.json');
      const group = (results: unknown) => ({ id: 'g', prompt: 'p', createdAt: 't', folder: '/f', candidates: [{ sessionName: 'a', model: 'x:y' }], results });
      fs.writeFileSync(file, JSON.stringify([group({ a: { tokens: 5, costUsd: 0.1, elapsedMs: null } })]));
      expect(new RaceStore(file).list()).toHaveLength(1);
      fs.writeFileSync(file, JSON.stringify([group({ a: { tokens: 'lots', costUsd: 0.1, elapsedMs: 1 } })]));
      expect(new RaceStore(file).list()).toHaveLength(0);
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

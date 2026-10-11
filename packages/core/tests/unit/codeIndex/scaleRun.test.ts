import { describe, expect, it } from 'vitest';
import { runScale } from '../../../src/services/codeIndex/benchmark/scaleRun.js';
import { scaleFailures } from '../../../src/services/codeIndex/benchmark/scaleReport.js';
import { realParser } from './kit.js';
import { MemoryStore } from './memoryStore.js';

describe('scale run', () => {
  it('measures a generated project and every gate holds on the in-memory store', async () => {
    const store = new MemoryStore();
    const parse = realParser();
    const result = await runScale({ files: 120, openStore: () => store, parse: (path, source) => parse(path, source), queries: 30 });
    expect(result.files).toBe(120);
    expect(scaleFailures(result)).toEqual([]);
  }, 60_000);
});

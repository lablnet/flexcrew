import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { expect, it } from 'vitest';
import { RipgrepAdapter } from '../../../src/tools/search/adapters/grep.js';

const adapter = new RipgrepAdapter();

it.skipIf(!(await adapter.isAvailable()))('searches for dash-prefixed CSS tokens and reports engine errors', async () => {
  const root = mkdtempSync(path.join(tmpdir(), 'flexcrew-search-'));
  try {
    writeFileSync(path.join(root, 'theme.css'), ':root { --old-accent: red; }\n');
    expect(await adapter.search('--old-accent', root, '*.css')).toMatchObject([{ path: 'theme.css', line: 1 }]);
    expect(await adapter.search('--missing', root, '*.css')).toEqual([]);
    await expect(adapter.search('[', root, '*.css')).rejects.toThrow();
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

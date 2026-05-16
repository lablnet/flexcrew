import { describe, expect, it } from 'vitest';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DataHubExportService } from '../../../src/services/datahub/exportService.js';

describe('DataHub export record fidelity', () => {
  it('retains sparse columns and quotes headers/newlines correctly in delimited output', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'datahub-export-fidelity-'));
    try {
      const output = join(dir, 'nested', 'records.csv');
      const rows = [
        { 'company,name': 'Alpha' },
        { 'company,name': 'Beta', description: 'line 1\rline 2' },
      ];
      await DataHubExportService.exportDataset('csv', output, 'Companies', rows);
      expect(readFileSync(output, 'utf8')).toBe(
        '"company,name",description\nAlpha,\nBeta,"line 1\rline 2"'
      );
      const empty = join(dir, 'other', 'empty.csv');
      await DataHubExportService.exportDataset('csv', empty, 'Empty', []);
      expect(readFileSync(empty, 'utf8')).toBe('');
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

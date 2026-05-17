import { describe, expect, it } from 'vitest';
import { parseTabularFile } from '../../../src/utils/tabular.js';

describe('parseTabularFile', () => {
  it('parses valid CSV bytes correctly', async () => {
    const csv = 'date,description,amount\n2026-01-01,Product sales,500.00\n2026-01-02,Consulting,1200.00';
    const bytes = new TextEncoder().encode(csv);
    const result = await parseTabularFile('transactions.csv', bytes);

    expect(result.source).toBe('transactions.csv');
    expect(result.tables).toHaveLength(1);
    expect(result.tables[0].sheet).toBe('CSV');
    expect(result.tables[0].headers).toEqual(['date', 'description', 'amount']);
    expect(result.tables[0].rows).toEqual([
      ['2026-01-01', 'Product sales', '500.00'],
      ['2026-01-02', 'Consulting', '1200.00'],
    ]);
  });

  it('rejects empty files', async () => {
    const bytes = new Uint8Array(0);
    await expect(parseTabularFile('empty.csv', bytes)).rejects.toThrow('Choose a non-empty file');
  });

  it('rejects unsupported extensions', async () => {
    const bytes = new TextEncoder().encode('hello world');
    await expect(parseTabularFile('notes.txt', bytes)).rejects.toThrow('Choose a CSV or XLSX file.');
  });

  it('rejects CSV with missing headers', async () => {
    const csv = '\n';
    const bytes = new TextEncoder().encode(csv);
    await expect(parseTabularFile('noheaders.csv', bytes)).rejects.toThrow(
      'The first row must contain column headers.'
    );
  });
});


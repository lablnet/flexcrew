import { describe, it, expect } from 'vitest';
import {
  formatDiagnostics,
  parseEslintJson,
  parseTscOutput,
} from '../../../src/utils/codeIntel.js';

describe('codeIntel diagnostics parsing', () => {
  it('parses tsc output lines', () => {
    const output = 'src/app.ts(10,5): error TS2322: Type string is not assignable to type number.';
    const entries = parseTscOutput(output);
    expect(entries).toHaveLength(1);
    expect(entries[0].file).toBe('src/app.ts');
    expect(entries[0].line).toBe(10);
  });

  it('parses eslint json output', () => {
    const json = JSON.stringify([
      {
        filePath: '/proj/src/a.ts',
        messages: [{ line: 2, column: 1, severity: 2, message: 'Unexpected any' }],
      },
    ]);
    const entries = parseEslintJson(json);
    expect(entries).toHaveLength(1);
    expect(entries[0].severity).toBe('error');
  });

  it('formats diagnostics for display', () => {
    const text = formatDiagnostics([
      { file: 'a.ts', line: 1, severity: 'error', message: 'boom' },
    ]);
    expect(text).toContain('ERROR a.ts:1');
    expect(text).toContain('boom');
  });
});
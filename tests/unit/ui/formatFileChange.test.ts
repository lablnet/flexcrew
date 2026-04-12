import { describe, it, expect } from 'vitest';
import { formatNiceFileChange } from '../../../src/ui/utils/formatFileChange.js';

describe('formatNiceFileChange', () => {
  it('formats a simple diff with file path', () => {
    const content = [
      '[OK] Edited src/foo.ts',
      '```diff',
      '--- a/src/foo.ts',
      '+++ b/src/foo.ts',
      '@@ -1,1 +1,1 @@',
      '-old line',
      '+new line',
      '```'
    ].join('\n');

    const result = formatNiceFileChange(content);
    expect(result).toContain('src/foo.ts');
    expect(result).toContain('[red]');
    expect(result).toContain('[green]');
    expect(result).toContain('old line');
    expect(result).toContain('new line');
  });

  it('falls back when no diff structure is present', () => {
    const result = formatNiceFileChange('plain message without diff markers');
    expect(result).toContain('=== Edit unknown file ===');
  });

  it('detects Add action when only additions are present', () => {
    const content = [
      '[OK] Wrote src/new.ts',
      '```diff',
      '+++ b/src/new.ts',
      '+export const x = 1;',
      '```',
    ].join('\n');

    const result = formatNiceFileChange(content);
    expect(result).toContain('[green]Add[/green]');
    expect(result).toContain('src/new.ts');
  });

  it('detects Delete action when only removals are present', () => {
    const content = [
      'for src/old.ts:',
      '```diff',
      '--- a/src/old.ts',
      '-removed line',
      '```',
    ].join('\n');

    const result = formatNiceFileChange(content);
    expect(result).toContain('[red]Delete[/red]');
    expect(result).toContain('src/old.ts');
  });

  it('extracts path from +++ b/ header', () => {
    const content = [
      '```diff',
      '--- a/lib/util.ts',
      '+++ b/lib/util.ts',
      '@@ -1 +1 @@',
      '-a',
      '+b',
      '```',
    ].join('\n');

    const result = formatNiceFileChange(content);
    expect(result).toContain('lib/util.ts');
    expect(result).toContain('[yellow]Edit[/yellow]');
  });
});
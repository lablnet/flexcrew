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
});
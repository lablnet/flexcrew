import { describe, it, expect } from 'vitest';
import { formatNiceFileChange, parseFileChange } from '../../../src/utils/formatFileChange.js';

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

  it.each(['Applied proposal', 'Undid shell edits'])('renders %s with all changed paths', (action) => {
    const result = formatNiceFileChange([
      `[OK] ${action} aabb-1234: src/one file.ts, src/two.ts`,
      '```diff',
      '--- a/src/one file.ts',
      '+++ b/src/one file.ts',
      '@@ -1 +1 @@',
      '-before',
      '+after',
      '```',
    ].join('\n'));
    expect(result).toContain('src/one file.ts, src/two.ts');
    expect(result).toContain('before');
    expect(result).toContain('after');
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

describe('parseFileChange for a file on a remote machine', () => {
  it('reads the path and the machine from server_write_file', () => {
    const parsed = parseFileChange([
      '[OK] Wrote /var/www/html/index.html on Test box (615 bytes). The previous version is kept at /home/deploy/.flexcrew-backups/x; to undo, copy it back.',
      '@@ -1 +1 @@',
      '-<title>Welcome to nginx!</title>',
      '+<title>Welcome to FlexCrew!</title>',
    ].join('\n'));
    expect(parsed.filePath).toBe('/var/www/html/index.html');
    expect(parsed.machine).toBe('Test box');
  });

  it('leaves local changes without a machine', () => {
    expect(parseFileChange('[OK] Wrote src/a.ts (3 bytes)').machine).toBeUndefined();
    expect(parseFileChange('[OK] Edited src/foo.ts\n@@ -1 +1 @@\n-a\n+b').machine).toBeUndefined();
  });
});

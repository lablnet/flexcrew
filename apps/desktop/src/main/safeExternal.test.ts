import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ shell: { openExternal: vi.fn(async () => undefined) } }));

import { isLaunchableFile, isSafeExternalUrl } from './safeExternal.js';

describe('isSafeExternalUrl', () => {
  it('allows web and mail addresses only', () => {
    for (const url of ['https://example.com/a?b=1', 'http://localhost:3000', 'mailto:a@b.co']) expect(isSafeExternalUrl(url)).toBe(true);
    for (const url of ['file:///etc/passwd', 'smb://host/share', 'ms-msdt:/id x', 'vscode://x', 'javascript:alert(1)', 'not a url', '', 'x'.repeat(5000), 5, null]) expect(isSafeExternalUrl(url)).toBe(false);
  });
});

describe('isLaunchableFile', () => {
  it('flags programs, scripts and installers, and not documents', () => {
    for (const file of ['/p/run.sh', '/p/Setup.EXE', '/p/x.command', '/p/App.app', '/p/a.ps1', '/p/a.bat', '/p/shortcut.lnk', '/p/img.dmg', '/p/a.jar', '/p/a.js']) expect(isLaunchableFile(file)).toBe(true);
    for (const file of ['/p/readme.md', '/p/photo.png', '/p/report.pdf', '/p/data.csv', '/p/script.sh.txt']) expect(isLaunchableFile(file)).toBe(false);
  });
});

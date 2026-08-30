import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ shell: { openExternal: vi.fn(async () => undefined) } }));

import { isSafeExternalUrl } from './safeExternal.js';

describe('isSafeExternalUrl', () => {
  it('allows web and mail addresses only', () => {
    for (const url of ['https://example.com/a?b=1', 'http://localhost:3000', 'mailto:a@b.co']) expect(isSafeExternalUrl(url)).toBe(true);
    for (const url of ['file:///etc/passwd', 'smb://host/share', 'ms-msdt:/id x', 'vscode://x', 'javascript:alert(1)', 'not a url', '', 'x'.repeat(5000), 5, null]) expect(isSafeExternalUrl(url)).toBe(false);
  });
});

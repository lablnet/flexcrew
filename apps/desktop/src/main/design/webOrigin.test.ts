import { describe, expect, it, vi } from 'vitest';

vi.mock('electron', () => ({ BrowserWindow: class {}, session: {}, nativeImage: {}, app: { getPath: () => '/tmp' } }));
vi.mock('@flexcrew/core/paths/flexcrewPaths.js', () => ({ getFlexCrewHome: () => '/tmp' }));

import { webOriginOf } from './designCompareHost.js';

describe('webOriginOf', () => {
  it('gives the origin of web addresses only, so two file: URLs are never "the same origin"', () => {
    expect(webOriginOf('http://localhost:5173/a?b=1')).toBe('http://localhost:5173');
    expect(webOriginOf('https://example.com')).toBe('https://example.com');
    for (const address of ['file:///etc/passwd', 'file:///tmp/x.html', 'data:text/html,hi', 'javascript:1', 'ftp://x', 'nonsense', '']) expect(webOriginOf(address)).toBeNull();
  });
});

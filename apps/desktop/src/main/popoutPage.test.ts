import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { describe, expect, it } from 'vitest';
import { isApplicationPage, isPopoutPage } from './popoutPage.js';

// Real absolute paths for this system (a drive letter on Windows), as Electron reports them.
const bundledDir = resolve('/app/out/renderer');
const dirUrl = pathToFileURL(bundledDir).href;
const fileUrl = (file: string) => pathToFileURL(resolve(file)).href;
const source = { bundledFile: resolve(bundledDir, 'popout.html'), devOrigin: 'http://localhost:5173' };

describe('isPopoutPage', () => {
  it('accepts only the bundled file or the dev server\'s own page', () => {
    expect(isPopoutPage(`${dirUrl}/popout.html`, source)).toBe(true);
    expect(isPopoutPage('http://localhost:5173/popout.html', source)).toBe(true);
    for (const url of [fileUrl('/tmp/popout.html'), `${dirUrl}/../popout.html`, 'http://localhost:5173/other.html', 'http://evil.test/popout.html', 'https://localhost:5173/popout.html', 'about:blank', 'nonsense']) {
      expect(isPopoutPage(url, source)).toBe(false);
    }
    expect(isPopoutPage('http://localhost:5173/popout.html', { bundledFile: source.bundledFile })).toBe(false);
  });
});

describe('isApplicationPage', () => {
  const app = { bundledDir, devOrigin: 'http://localhost:5173' };
  it('accepts the bundled pages and the dev origin only', () => {
    expect(isApplicationPage(`${dirUrl}/index.html`, app)).toBe(true);
    expect(isApplicationPage(`${dirUrl}/index.html#/x`, app)).toBe(true);
    expect(isApplicationPage('http://localhost:5173/', app)).toBe(true);
    for (const url of ['https://evil.example/', fileUrl('/tmp/index.html'), `${dirUrl}-evil/index.html`, `${dirUrl}/../x.html`, 'http://localhost:9999/', 'about:blank', 'nonsense']) {
      expect(isApplicationPage(url, app)).toBe(false);
    }
    expect(isApplicationPage('http://localhost:5173/', { bundledDir: app.bundledDir })).toBe(false);
  });
});

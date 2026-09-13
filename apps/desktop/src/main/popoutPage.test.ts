import { describe, expect, it } from 'vitest';
import { isApplicationPage, isPopoutPage } from './popoutPage.js';

const source = { bundledFile: '/app/out/renderer/popout.html', devOrigin: 'http://localhost:5173' };

describe('isPopoutPage', () => {
  it('accepts only the bundled file or the dev server\'s own page', () => {
    expect(isPopoutPage('file:///app/out/renderer/popout.html', source)).toBe(true);
    expect(isPopoutPage('http://localhost:5173/popout.html', source)).toBe(true);
    for (const url of ['file:///tmp/popout.html', 'file:///app/out/renderer/../popout.html', 'http://localhost:5173/other.html', 'http://evil.test/popout.html', 'https://localhost:5173/popout.html', 'about:blank', 'nonsense']) {
      expect(isPopoutPage(url, source)).toBe(false);
    }
    expect(isPopoutPage('http://localhost:5173/popout.html', { bundledFile: source.bundledFile })).toBe(false);
  });
});

describe('isApplicationPage', () => {
  const app = { bundledDir: '/app/out/renderer', devOrigin: 'http://localhost:5173' };
  it('accepts the bundled pages and the dev origin only', () => {
    expect(isApplicationPage('file:///app/out/renderer/index.html', app)).toBe(true);
    expect(isApplicationPage('file:///app/out/renderer/index.html#/x', app)).toBe(true);
    expect(isApplicationPage('http://localhost:5173/', app)).toBe(true);
    for (const url of ['https://evil.example/', 'file:///tmp/index.html', 'file:///app/out/renderer-evil/index.html', 'file:///app/out/renderer/../x.html', 'http://localhost:9999/', 'about:blank', 'nonsense']) {
      expect(isApplicationPage(url, app)).toBe(false);
    }
    expect(isApplicationPage('http://localhost:5173/', { bundledDir: app.bundledDir })).toBe(false);
  });
});

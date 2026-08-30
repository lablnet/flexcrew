import { describe, expect, it } from 'vitest';
import { isPopoutPage } from './popoutPage.js';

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

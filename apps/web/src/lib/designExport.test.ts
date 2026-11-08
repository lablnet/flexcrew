import { describe, expect, it } from 'vitest';
import { designToHtml, designToSvg, hasPrototype } from './designExport.js';
import type { DesignNode } from './types.js';

const node = (over: Partial<DesignNode>): DesignNode => ({ id: '1', name: 'Box', kind: 'button', x: 10, y: 20, width: 100, height: 40, fill: '#336699', textColor: '#ffffff', label: 'Go', radius: 6, ...over });

describe('design export', () => {
  it('escapes labels and names in both formats', () => {
    const nodes = [node({ label: '<script>alert(1)</script>', name: 'a"b' })];
    expect(designToSvg(nodes)).not.toContain('<script>');
    expect(designToHtml(nodes)).not.toContain('<script>');
    expect(designToHtml(nodes)).toContain('title="a&quot;b"');
  });
  it('drops colours that could break out of the attribute', () => {
    const svg = designToSvg([node({ fill: '"/><script>x</script>' })]);
    expect(svg).not.toContain('script');
    expect(designToHtml([node({ textColor: 'red;background:url(x)' })])).not.toContain('url(x)');
  });
  it('sizes the page to fit the layers', () => {
    expect(designToSvg([node({ x: 900, width: 200 })])).toContain('width="1120"');
    expect(designToHtml([node({})])).toContain('<button');
  });

  it('makes a clickable prototype when a layer opens a frame', () => {
    const nodes = [
      node({ id: 'home', kind: 'frame', name: 'Home', x: 0, y: 0, width: 400, height: 300 }),
      node({ id: 'go', kind: 'button', x: 20, y: 20, link: 'detail' }),
      node({ id: 'detail', kind: 'frame', name: 'Detail', x: 500, y: 0, width: 400, height: 300 }),
    ];
    const html = designToHtml(nodes);
    expect(html).toContain('data-goto="detail"');
    expect(html).toContain('data-screen="home"');
    expect(html).toContain('<script>');
    expect(hasPrototype(nodes)).toBe(true);
  });
  it('ignores links to frames that do not exist and adds no script', () => {
    const nodes = [node({ link: 'gone' })];
    expect(hasPrototype(nodes)).toBe(false);
    expect(designToHtml(nodes)).not.toContain('<script>');
  });
  it('cannot be broken out of through a frame id', () => {
    const html = designToHtml([node({ id: '</script><b>', kind: 'frame', link: undefined }), node({ id: 'b', link: '</script><b>' })]);
    expect(html.match(/<\/script>/g)?.length ?? 0).toBe(1);
  });

  it('adds an entrance animation class and honours reduced motion', () => {
    const html = designToHtml([node({ animation: 'slide-up' })]);
    expect(html).toContain('class="fc-slide-up"');
    expect(html).toContain('prefers-reduced-motion');
  });
  it('ignores an unknown animation name', () => {
    expect(designToHtml([node({ animation: 'x" onmouseover="y' as never })])).not.toContain('onmouseover');
  });
});

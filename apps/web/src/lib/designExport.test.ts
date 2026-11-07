import { describe, expect, it } from 'vitest';
import { designToHtml, designToSvg } from './designExport.js';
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
});

import { describe, expect, it } from 'vitest';
import { checkDesignLayout } from '../../src/apps/runs/service/studioTools.js';
import { htmlToText, parseSearchResults } from '../../src/apps/runs/service/webTools.js';

const node = (over: Partial<Parameters<typeof checkDesignLayout>[0][number]>) => ({
  id: 'a', name: 'A', kind: 'card' as const, x: 0, y: 0, width: 100, height: 50, fill: '#fff', textColor: '#000', label: '', radius: 0, ...over,
});

describe('htmlToText', () => {
  it('drops scripts and tags and decodes entities', () => {
    expect(htmlToText('<p>Hi &amp; bye</p><script>alert(1)</script><div>Next</div>')).toBe('Hi & bye\nNext');
  });
});

describe('parseSearchResults', () => {
  it('unwraps redirect links and skips non-http results', () => {
    const html = `<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fa&amp;rut=1">Example <b>A</b></a>
      <a class="result__snippet" href="x">A snippet</a>
      <a class="result__a" href="javascript:alert(1)">Bad</a>`;
    const found = parseSearchResults(html, 5);
    expect(found).toHaveLength(1);
    expect(found[0]).toMatchObject({ url: 'https://example.com/a', title: 'Example A', snippet: 'A snippet' });
  });
});

describe('checkDesignLayout', () => {
  it('reports overlaps, duplicate ids and elements outside their frame', () => {
    const problems = checkDesignLayout([
      node({ id: 'f', name: 'Frame', kind: 'frame', width: 200, height: 200 }),
      node({ id: 'a', name: 'One', x: 10, y: 10 }),
      node({ id: 'b', name: 'Two', x: 20, y: 20 }),
      node({ id: 'c', name: 'Out', x: 150, y: 150 }),
      node({ id: 'c', name: 'Dup', x: 0, y: 190, width: 10, height: 5 }),
    ]);
    expect(problems.join('\n')).toMatch(/overlaps/);
    expect(problems.join('\n')).toMatch(/Duplicate id/);
    expect(problems.join('\n')).toMatch(/outside frame/);
  });
  it('is clean for separated elements', () => {
    expect(checkDesignLayout([node({ id: 'a', x: 0 }), node({ id: 'b', x: 200 })])).toEqual([]);
  });
});

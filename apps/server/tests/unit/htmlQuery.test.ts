import { describe, expect, it } from 'vitest';
import { parseHtml, parseSelector, selectAll, textContent } from '../../src/apps/datasets/service/htmlQuery.js';

const page = `<!doctype html><html><body>
<script>var x = "<div class='card'>no</div>";</script>
<ul id="list">
  <li class="card hot"><a href="/a?x=1&amp;y=2">Alpha &amp; Co</a> <span class="price">$10</span></li>
  <li class="card"><a href="/b">Beta</a><span class="price">$20</span><br><img src="x.png"></li>
  <li class="other"><span class="price">$99</span></li>
</ul></body></html>`;

describe('selectAll', () => {
  const root = parseHtml(page);
  it('finds by class and ignores script text', () => expect(selectAll(root, '.card')).toHaveLength(2));
  it('combines tag, class and id', () => {
    expect(selectAll(root, 'li.card.hot')).toHaveLength(1);
    expect(selectAll(root, 'ul#list li')).toHaveLength(3);
  });
  it('supports descendant and child combinators', () => {
    expect(selectAll(root, 'li.card .price').map(textContent)).toEqual(['$10', '$20']);
    expect(selectAll(root, 'ul > li')).toHaveLength(3);
    expect(selectAll(root, 'ul > .price')).toHaveLength(0);
  });
  it('matches attributes', () => {
    expect(selectAll(root, 'a[href]')).toHaveLength(2);
    expect(selectAll(root, 'a[href="/b"]').map(textContent)).toEqual(['Beta']);
  });
  it('searches inside a scope only', () => {
    const [row] = selectAll(root, 'li.card.hot');
    expect(selectAll(row!, '.price').map(textContent)).toEqual(['$10']);
  });
  it('decodes text and attributes', () => {
    const [a] = selectAll(root, 'li.hot a');
    expect(textContent(a!)).toBe('Alpha & Co');
    expect(a!.attrs.href).toBe('/a?x=1&y=2');
  });
  it('gives nothing for unsupported selectors', () => {
    expect(selectAll(root, 'li:nth-child(2)')).toEqual([]);
    expect(parseSelector('')).toBeNull();
  });
});

describe('parseHtml', () => {
  it('survives unclosed and stray tags', () => {
    const root = parseHtml('<div><p>one<p>two</div></span><b>bold');
    expect(selectAll(root, 'p').map(textContent)).toEqual(['one two', 'two']);
    expect(selectAll(root, 'b').map(textContent)).toEqual(['bold']);
  });
});

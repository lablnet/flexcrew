import { describe, expect, it } from 'vitest';
import { extractRows, isDue, templateBody } from '../../src/apps/datasets/service/extraction.js';

const html = `<table><tr class="item"><td class="n"><a href="/p/1">One</a></td><td class="p">$1</td></tr>
<tr class="item"><td class="n"><a href="https://x.test/p/2">Two</a></td><td class="p"></td></tr><tr class="item"></tr></table>`;
const fields = [{ name: 'Name', selector: '.n a' }, { name: 'Link', selector: '.n a', attr: 'href' }, { name: 'Price', selector: '.p' }];

describe('extractRows', () => {
  it('reads text and attributes per row, resolves links, and drops empty rows', () => {
    const out = extractRows(html, 'tr.item', fields, 'https://shop.test/list');
    expect(out.columns).toEqual(['Name', 'Link', 'Price']);
    expect(out.rows).toEqual([
      { Name: 'One', Link: 'https://shop.test/p/1', Price: '$1' },
      { Name: 'Two', Link: 'https://x.test/p/2', Price: '' },
    ]);
  });
  it('finds nothing when the row selector matches nothing', () => expect(extractRows(html, '.nope', fields).rows).toEqual([]));
});

describe('templateBody', () => {
  const ok = { name: 'T', url: 'https://a.test/x', rowSelector: 'tr', fields: [{ name: 'a', selector: 'td' }] };
  it('accepts a simple template', () => expect(templateBody.safeParse(ok).success).toBe(true));
  it('refuses non-http addresses, unsupported selectors and duplicate field names', () => {
    expect(templateBody.safeParse({ ...ok, url: 'file:///etc/passwd' }).success).toBe(false);
    expect(templateBody.safeParse({ ...ok, rowSelector: 'tr:nth-child(2)' }).success).toBe(false);
    expect(templateBody.safeParse({ ...ok, fields: [{ name: 'a', selector: 'td' }, { name: 'a', selector: 'th' }] }).success).toBe(false);
    expect(templateBody.safeParse({ ...ok, fields: [{ name: 'a', selector: 'td', attr: 'on click' }] }).success).toBe(false);
  });
});

describe('isDue', () => {
  it('is due at or after the time, never when unscheduled', () => {
    const now = new Date('2026-01-01T12:00:00Z');
    expect(isDue('2026-01-01T11:59:00Z', now)).toBe(true);
    expect(isDue('2026-01-01T12:01:00Z', now)).toBe(false);
    expect(isDue(null, now)).toBe(false);
  });
});

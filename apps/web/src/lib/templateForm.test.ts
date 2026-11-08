import { describe, expect, it } from 'vitest';
import { buildTemplate, parseFieldLines } from './templateForm.js';

describe('parseFieldLines', () => {
  it('reads names, selectors and attributes', () => {
    expect(parseFieldLines('Title = h2.t\nLink = a.t @href\n\n').fields).toEqual([{ name: 'Title', selector: 'h2.t' }, { name: 'Link', selector: 'a.t', attr: 'href' }]);
  });
  it('reports the line that is wrong', () => {
    expect(parseFieldLines('ok = a\nbroken').error).toContain('Line 2');
    expect(parseFieldLines('x = ').error).toContain('Line 1');
    expect(parseFieldLines('').error).toBe('Add at least one field');
  });
});

describe('buildTemplate', () => {
  const form = { name: 'N', url: 'https://a.test', rowSelector: 'li', fieldLines: 'a = b', intervalHours: '' };
  it('builds a by-hand template', () => expect(buildTemplate(form).input).toMatchObject({ intervalHours: null, fields: [{ name: 'a', selector: 'b' }] }));
  it('checks the interval and required parts', () => {
    expect(buildTemplate({ ...form, intervalHours: '0' }).error).toContain('1 to 168');
    expect(buildTemplate({ ...form, intervalHours: '2.5' }).error).toContain('1 to 168');
    expect(buildTemplate({ ...form, url: ' ' }).error).toContain('required');
    expect(buildTemplate({ ...form, intervalHours: '24' }).input?.intervalHours).toBe(24);
  });
});

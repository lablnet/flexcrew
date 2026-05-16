import { describe, expect, it, vi } from 'vitest';
import {
  buildSelectedTemplate,
  builderFieldName,
} from '../../../src/services/datahub/templateBuilder.js';
import {
  executeNativeTemplates,
  type TemplatePage,
} from '../../../src/services/datahub/nativeTemplateExecutor.js';
import type { BuilderField } from '../../../src/types/datahubBuilder.js';

const fields: BuilderField[] = [
  {
    id: 'name',
    name: 'Company name',
    selector: '#companies > article:nth-of-type(1) h2',
    sample: 'Alpha',
    dataType: 'text',
    group: {
      selector: '#companies > article',
      xpath: "//*[@id='companies']/*[local-name()='article']",
      relativeXPath: "/*[local-name()='h2']",
      count: 3,
    },
  },
  {
    id: 'url',
    name: 'Website',
    selector: '#companies > article:nth-of-type(3) a',
    sample: '/gamma',
    dataType: 'href',
    group: {
      selector: '#companies > article',
      xpath: "//*[@id='companies']/*[local-name()='article']",
      relativeXPath: "/*[local-name()='a']",
      count: 3,
    },
  },
];
describe('Human selected template compilation', () => {
  it('retains readable labels and rejects unsafe or ambiguous names', () => {
    expect(builderFieldName(' Company   name ')).toBe('Company name');
    for (const name of ['', '__proto__', 'constructor', 'prototype', 'x'.repeat(81)])
      expect(() => builderFieldName(name)).toThrow();
    expect(() =>
      buildSelectedTemplate(
        'https://example.com',
        [fields[0], { ...fields[1], name: 'company NAME' }],
        'single'
      )
    ).toThrow('unique');
  });
  it('requires HTTP source and actual selected fields', () => {
    expect(() => buildSelectedTemplate('file:///etc/passwd', fields, 'single')).toThrow();
    expect(() => buildSelectedTemplate('https://example.com', [], 'single')).toThrow();
    expect(() =>
      buildSelectedTemplate(
        'https://example.com',
        [fields[0], { ...fields[1], group: undefined }],
        'repeated'
      )
    ).toThrow('same repeated');
  });
  it('replays navigation and copies optional recorded setup without mutating it', () => {
    const setup = [
      { id: 'open', action: 'navigate' as const, value: 'https://example.com' },
      { id: 'show', action: 'click' as const, object: '#show' },
    ];
    const template = buildSelectedTemplate('https://example.com/team', fields, 'single', setup)[0];
    expect(template.initSteps).toEqual(setup);
    template.initSteps[0].value = 'https://changed.example';
    expect(setup[0].value).toBe('https://example.com');
    expect(
      buildSelectedTemplate('https://example.com/team', fields, 'single')[0].initSteps[0].value
    ).toBe('https://example.com/team');
  });
  it('keeps sparse repeated values on their original rows rather than shifting URLs', async () => {
    const extract = vi.fn(async (locator: { value: string }) => {
      if (locator.value === '#companies > article') return ['Alpha', 'Beta', 'Gamma'];
      const row = Number(locator.value.match(/\)\[(\d+)\]/)?.[1]);
      return locator.value.endsWith("/*[local-name()='h2']")
        ? [['Alpha', 'Beta', 'Gamma'][row - 1]]
        : row === 2
          ? []
          : ['/company-' + row];
    });
    const page: TemplatePage = {
      check: vi.fn(),
      navigate: vi.fn(),
      click: vi.fn(),
      fill: vi.fn(),
      scroll: vi.fn(),
      wait: vi.fn(),
      exists: vi.fn(async () => true),
      extract,
    };
    const rows = await executeNativeTemplates(
      buildSelectedTemplate('https://example.com', fields, 'repeated'),
      page
    );
    expect(rows).toEqual([
      { 'Company name': 'Alpha', Website: '/company-1' },
      { 'Company name': 'Beta', Website: null },
      { 'Company name': 'Gamma', Website: '/company-3' },
    ]);
    expect(page.navigate).toHaveBeenCalledWith('https://example.com');
  });
  it('compiles and validates custom pagination strategies', () => {
    const nextPagination = {
      strategy: 'next' as const,
      nextButton: { object_type: 'css' as const, object: 'a.next-page', wait: 800 },
      maxPages: 5,
    };
    const template = buildSelectedTemplate(
      'https://example.com',
      fields,
      'single',
      [],
      nextPagination
    )[0];
    expect(template.pagination).toEqual(nextPagination);

    const scrollPagination = {
      strategy: 'scroll' as const,
      scroll: { offset: 800, delay: 300 },
      maxPages: 4,
    };
    const scrollTemplate = buildSelectedTemplate(
      'https://example.com',
      fields,
      'single',
      [],
      scrollPagination
    )[0];
    expect(scrollTemplate.pagination).toEqual(scrollPagination);

    expect(() =>
      buildSelectedTemplate('https://example.com', fields, 'single', [], {
        strategy: 'next' as const,
        nextButton: { object_type: 'css' as const, object: ' ' },
        maxPages: 3,
      })
    ).toThrow('Next-page pagination requires a button selector');

    expect(() =>
      buildSelectedTemplate('https://example.com', fields, 'single', [], {
        strategy: 'next' as const,
        nextButton: { object_type: 'css' as const, object: 'a.next' },
        maxPages: 0,
      })
    ).toThrow('maxPages must be between 1 and 100');
  });
});

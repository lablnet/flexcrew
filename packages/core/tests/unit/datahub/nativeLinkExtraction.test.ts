import { describe, expect, it, vi } from 'vitest';
import {
  executeNativeTemplates,
  type TemplatePage,
} from '../../../src/services/datahub/nativeTemplateExecutor.js';
import { requiresNativeLinks } from '../../../src/services/datahub/nativeLinkExtraction.js';
import { buildSelectedTemplate } from '../../../src/services/datahub/templateBuilder.js';
import { StepWrightRunner } from '../../../src/services/datahub/stepwrightRunner.js';
import type { TabTemplate } from '../../../src/types/datahub.js';

/** Simulate a list and distinct detail documents without external network timing. */
function fixture(links: unknown[] = ['/alpha', null, '/gamma']) {
  let current = 'https://example.com/list';
  const page: TemplatePage = {
    check: vi.fn(),
    currentUrl: () => current,
    progress: vi.fn(),
    navigate: vi.fn(async (url) => {
      current = url;
    }),
    click: vi.fn(),
    fill: vi.fn(),
    scroll: vi.fn(),
    wait: vi.fn(),
    exists: vi.fn(async () => true),
    extract: vi.fn(async (locator) => {
      if (locator.value === '.name')
        return links.map((_, i) => ['Alpha', 'Beta', 'Gamma'][i] ?? 'Company ' + i);
      if (locator.value === '.link') return links;
      if (locator.value === '#description')
        return [current.includes('/alpha') ? 'Alpha detail' : 'Gamma detail'];
      return [];
    }),
  };
  const template: TabTemplate = {
    tab: 'list',
    initSteps: [],
    perPageSteps: [
      { id: 'name', action: 'data', object: '.name', key: 'Name' },
      { id: 'url', action: 'data', object: '.link', key: 'Website', data_type: 'href' },
      {
        id: 'details',
        action: 'follow',
        key: 'Website',
        subSteps: [
          { id: 'description', action: 'data', object: '#description', key: 'Description' },
        ],
      },
    ],
  };
  return { page, template };
}

describe('Native linked-page extraction', () => {
  it('joins details to original rows, skips missing links, and restores the source', async () => {
    const { page, template } = fixture();
    expect(await executeNativeTemplates([template], page)).toEqual([
      { Name: 'Alpha', Website: '/alpha', Description: 'Alpha detail' },
      { Name: 'Beta', Website: null, Description: null },
      { Name: 'Gamma', Website: '/gamma', Description: 'Gamma detail' },
    ]);
    expect(vi.mocked(page.navigate).mock.calls.map((call) => call[0])).toEqual([
      'https://example.com/alpha',
      'https://example.com/gamma',
      'https://example.com/list',
    ]);
  });
  it('resolves linked paths against the document base without changing the return destination', async () => {
    const { page, template } = fixture(['alpha']);
    page.baseUrl = async () => 'https://example.com/directory/';
    await executeNativeTemplates([template], page);
    expect(vi.mocked(page.navigate).mock.calls.map((call) => call[0])).toEqual([
      'https://example.com/directory/alpha',
      'https://example.com/list',
    ]);
  });
  it('validates every URL before visiting any linked document', async () => {
    for (const unsafe of [
      'javascript:alert(1)',
      'file:///etc/passwd',
      'https://user:password@example.com',
      'mailto:test@example.com',
    ]) {
      const { page, template } = fixture(['/alpha', unsafe]);
      await expect(executeNativeTemplates([template], page)).rejects.toThrow('HTTP(S)');
      expect(page.navigate).not.toHaveBeenCalled();
    }
  });
  it('bounds linked requests and rejects unextracted link columns', async () => {
    const { page, template } = fixture(Array.from({ length: 101 }, () => '/alpha'));
    await expect(executeNativeTemplates([template], page)).rejects.toThrow('100 pages');
    expect(page.navigate).not.toHaveBeenCalled();
    const missing = fixture();
    missing.template.perPageSteps[2].key = 'Unknown';
    await expect(executeNativeTemplates([missing.template], missing.page)).rejects.toThrow(
      'not extracted'
    );
  });
  it('fails empty detail extraction instead of claiming success from a parent name', async () => {
    const { page, template } = fixture(['/alpha']);
    template.perPageSteps[2].subSteps![0].object = '#missing';
    await expect(executeNativeTemplates([template], page)).rejects.toThrow('no usable detail');
    expect(page.currentUrl!()).toBe('https://example.com/alpha');
  });
  it('does not continue to the next link after failure or cancellation', async () => {
    const { page, template } = fixture(['/alpha', '/gamma']);
    vi.mocked(page.navigate).mockRejectedValueOnce(new Error('Navigation timed out'));
    await expect(executeNativeTemplates([template], page)).rejects.toThrow('Navigation timed out');
    expect(page.navigate).toHaveBeenCalledTimes(1);
    const cancelled = fixture(['/alpha', '/gamma']);
    vi.mocked(cancelled.page.extract).mockImplementation(async (locator) => {
      if (locator.value === '.name') return ['Alpha', 'Gamma'];
      if (locator.value === '.link') return ['/alpha', '/gamma'];
      vi.mocked(cancelled.page.check).mockImplementation(() => {
        throw new Error('Cancelled');
      });
      return ['detail'];
    });
    await expect(executeNativeTemplates([cancelled.template], cancelled.page)).rejects.toThrow(
      'Cancelled'
    );
    expect(cancelled.page.navigate).toHaveBeenCalledTimes(1);
  });
  it('rejects malformed follow steps before browser side effects', async () => {
    const { page, template } = fixture();
    template.perPageSteps.push({ id: 'later', action: 'wait', wait: 1 });
    await expect(executeNativeTemplates([template], page)).rejects.toThrow('final step');
    expect(page.extract).not.toHaveBeenCalled();
  });
  it('compiles source and detail fields into an explicit native follow definition', () => {
    const fields = [
      { id: 'url', name: 'Website', selector: 'a', dataType: 'href' as const, sample: '/alpha' },
      {
        id: 'description',
        parentId: 'url',
        name: 'Description',
        selector: '#description',
        dataType: 'text' as const,
        sample: 'Alpha detail',
      },
    ];
    const templates = buildSelectedTemplate('https://example.com/list', fields, 'single');
    expect(templates[0].perPageSteps.at(-1)).toMatchObject({
      action: 'follow',
      key: 'Website',
      subSteps: [{ key: 'Description', object: '#description' }],
    });
    expect(requiresNativeLinks(templates)).toBe(true);
    expect(() =>
      buildSelectedTemplate(
        'https://example.com',
        [{ ...fields[0], dataType: 'text' }, fields[1]],
        'single'
      )
    ).toThrow('link URL');
    expect(() =>
      buildSelectedTemplate(
        'https://example.com',
        [fields[0], { ...fields[1], parentId: 'missing' }],
        'single'
      )
    ).toThrow('link URL');
  });
  it('reports native-only workflows clearly outside the desktop context', async () => {
    const { template } = fixture();
    await expect(StepWrightRunner.runTemplates([template])).rejects.toThrow(
      'desktop native adapter'
    );
  });
});

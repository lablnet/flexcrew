import { describe, expect, it, vi } from 'vitest';
import {
  executeNativeTemplates,
  validateBrowserUrl,
  type TemplatePage,
} from '../../../src/services/datahub/nativeTemplateExecutor.js';
import {
  getDataHubBrowserContext,
  withDataHubBrowserContext,
} from '../../../src/services/datahub/browserBridge.js';
import { TabTemplateSchema, type TabTemplate } from '../../../src/types/datahub.js';

const page = (): TemplatePage => ({
  check: vi.fn(),
  navigate: vi.fn(),
  click: vi.fn(),
  fill: vi.fn(),
  scroll: vi.fn(),
  wait: vi.fn(),
  exists: vi.fn(async () => true),
  extract: vi.fn(async () => ['Alpha', 'Beta']),
});
const flow = (overrides: Partial<TabTemplate> = {}): TabTemplate => ({
  tab: 'main',
  initSteps: [],
  perPageSteps: [{ id: 'name', action: 'data', object: '.company', key: 'name' }],
  ...overrides,
});

describe('Native Electron template adapter', () => {
  it('extracts aligned repeated rows and broadcasts a shared field', async () => {
    const adapter = page();
    adapter.extract = vi.fn(async (loc) =>
      loc.value === '.company' ? ['Alpha', 'Beta'] : ['Tech']
    );
    const result = await executeNativeTemplates(
      [
        flow({
          perPageSteps: [
            { id: 'name', action: 'data', object: '.company', key: 'name' },
            { id: 'category', action: 'data', object: 'h1', key: 'category' },
          ],
        }),
      ],
      adapter
    );
    expect(result).toEqual([
      { name: 'Alpha', category: 'Tech' },
      { name: 'Beta', category: 'Tech' },
    ]);
  });
  it('rejects mismatched data instead of silently associating unrelated records', async () => {
    const adapter = page();
    adapter.extract = vi.fn(async (loc) => (loc.value === '.company' ? ['Alpha', 'Beta'] : []));
    await expect(
      executeNativeTemplates(
        [
          flow({
            perPageSteps: [
              { id: 'name', action: 'data', object: '.company', key: 'name' },
              { id: 'price', action: 'data', object: '.price', key: 'price' },
            ],
          }),
        ],
        adapter
      )
    ).rejects.toThrow('different row counts');
  });
  it('bounds next pagination and stops when the next button is disabled or absent', async () => {
    const adapter = page();
    adapter.exists = vi.fn().mockResolvedValueOnce(true).mockResolvedValueOnce(false);
    const rows = await executeNativeTemplates(
      [
        flow({
          pagination: {
            strategy: 'next',
            nextButton: { object_type: 'css', object: '#next' },
            maxPages: 10,
          },
        }),
      ],
      adapter
    );
    expect(rows).toHaveLength(4);
    expect(adapter.click).toHaveBeenCalledTimes(1);
  });
  it('stops next pagination when a subsequent page is empty', async () => {
    const adapter1 = page();
    adapter1.extract = vi
      .fn()
      .mockResolvedValueOnce(['Item1', 'Item2'])
      .mockResolvedValueOnce([]);
    const rows1 = await executeNativeTemplates(
      [
        flow({
          pagination: {
            strategy: 'next',
            nextButton: { object_type: 'css', object: '#next' },
            maxPages: 5,
          },
        }),
      ],
      adapter1
    );
    expect(rows1).toHaveLength(2);
    expect(adapter1.click).toHaveBeenCalledTimes(1);
  });
  it('supports the local StepWright scroll config and legacy steps', async () => {
    const adapter = page();
    const template = TabTemplateSchema.parse({
      tab: 'legacy',
      steps: [{ id: 'name', action: 'data', object: '.company', key: 'name' }],
      pagination: { strategy: 'scroll', scroll: { offset: 400, delay: 100 }, maxPages: 2 },
    });
    expect(await executeNativeTemplates([template], adapter)).toHaveLength(4);
    expect(adapter.scroll).toHaveBeenCalledWith(400);
    expect(adapter.wait).toHaveBeenCalledWith(100);
  });
  it('validates all actions and URL schemes before navigation', async () => {
    const adapter = page();
    await expect(
      executeNativeTemplates(
        [
          flow({
            initSteps: [
              { id: 'nav', action: 'navigate', value: 'https://example.com' },
              { id: 'unsafe', action: 'custom', value: 'x' },
            ],
          }),
        ],
        adapter
      )
    ).rejects.toThrow('Unsupported native');
    expect(adapter.navigate).not.toHaveBeenCalled();
    expect(() => validateBrowserUrl('file:///etc/passwd')).toThrow('HTTP');
    expect(() => validateBrowserUrl('https://user:secret@example.com')).toThrow('credentials');
    expect(() =>
      TabTemplateSchema.parse({
        tab: 'unsafe',
        perPageSteps: [
          { id: 'x', action: 'data', object: 'body', key: 'x', onlyIf: 'arbitraryCode()' },
        ],
      })
    ).toThrow();
  });
  it('keeps concurrent tool contexts isolated by chat', async () => {
    const results = await Promise.all(
      ['chat-a', 'chat-b'].map((name) =>
        withDataHubBrowserContext(name, undefined, async () => {
          await Promise.resolve();
          return getDataHubBrowserContext()?.sessionName;
        })
      )
    );
    expect(results).toEqual(['chat-a', 'chat-b']);
    expect(getDataHubBrowserContext()).toBeUndefined();
  });
});

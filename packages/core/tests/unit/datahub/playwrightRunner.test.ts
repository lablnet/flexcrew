import { describe, expect, it, vi } from 'vitest';
import type { Page } from 'playwright-core';
import {
  createPlaywrightTemplatePage,
  toPlaywrightSelector,
} from '../../../src/services/datahub/playwrightRunner.js';

function createMockPage() {
  const waitFor = vi.fn().mockResolvedValue(undefined);
  const click = vi.fn().mockResolvedValue(undefined);
  const fill = vi.fn().mockResolvedValue(undefined);
  const isVisible = vi.fn().mockResolvedValue(true);
  const first = vi.fn(() => ({ waitFor, click, fill, isVisible }));
  const locator = vi.fn(() => ({ first }));
  const goto = vi.fn().mockResolvedValue(undefined);
  const evaluate = vi.fn().mockResolvedValue(['Alpha', 'Beta']);
  const waitForTimeout = vi.fn().mockResolvedValue(undefined);
  const url = vi.fn(() => 'https://example.com/list');

  const page = {
    locator,
    goto,
    evaluate,
    waitForTimeout,
    url,
  } as unknown as Page;

  return { page, locator, first, waitFor, click, fill, isVisible, goto, evaluate, waitForTimeout };
}

describe('playwrightRunner', () => {
  it('converts StepWright locators into Playwright selector strings', () => {
    expect(toPlaywrightSelector({ type: 'css', value: '.card > h2' })).toBe('.card > h2');
    expect(toPlaywrightSelector({ type: 'id', value: 'main-content' })).toBe(
      '[id="main-content"]'
    );
    expect(toPlaywrightSelector({ type: 'class', value: 'btn primary' })).toBe('.btn.primary');
    expect(toPlaywrightSelector({ type: 'name', value: 'email' })).toBe('[name="email"]');
    expect(toPlaywrightSelector({ type: 'xpath', value: '//div[@class="item"]' })).toBe(
      'xpath=//div[@class="item"]'
    );
    expect(() => toPlaywrightSelector({ type: 'css', value: '' })).toThrow('Invalid selector');
  });

  it('adapts Playwright Page operations to TemplatePage and enforces URL/abort checks', async () => {
    const controller = new AbortController();
    const mock = createMockPage();
    const templatePage = createPlaywrightTemplatePage(mock.page, controller.signal);

    await templatePage.navigate('https://example.com/items');
    expect(mock.goto).toHaveBeenCalledWith('https://example.com/items', {
      waitUntil: 'domcontentloaded',
    });

    await expect(templatePage.navigate('file:///etc/passwd')).rejects.toThrow(
      'HTTP(S) URL without embedded credentials'
    );

    await templatePage.ready?.({ type: 'css', value: '.row' }, 2500);
    expect(mock.locator).toHaveBeenCalledWith('.row');
    expect(mock.waitFor).toHaveBeenCalledWith({ state: 'attached', timeout: 2500 });

    await templatePage.click({ type: 'id', value: 'next-btn' });
    expect(mock.locator).toHaveBeenCalledWith('[id="next-btn"]');
    expect(mock.click).toHaveBeenCalled();

    await templatePage.fill({ type: 'name', value: 'q' }, 'flexcrew');
    expect(mock.locator).toHaveBeenCalledWith('[name="q"]');
    expect(mock.fill).toHaveBeenCalledWith('flexcrew');

    const extracted = await templatePage.extract({ type: 'css', value: '.title' }, 'text');
    expect(extracted).toEqual(['Alpha', 'Beta']);

    expect(await templatePage.exists({ type: 'css', value: '.next' })).toBe(true);
    await templatePage.scroll(400);
    await templatePage.wait(150);
    expect(mock.waitForTimeout).toHaveBeenCalledWith(150);
    expect(templatePage.currentUrl?.()).toBe('https://example.com/list');

    controller.abort();
    expect(() => templatePage.check()).toThrow('Cancelled');
  });
});

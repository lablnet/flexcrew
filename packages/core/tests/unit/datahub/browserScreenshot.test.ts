import { afterEach, describe, expect, it, vi } from 'vitest';
import { BrowserCommandSchema } from '../../../src/types/datahubBrowser.js';
import { DataHubBrowserTool } from '../../../src/tools/datahub/browser.js';
import {
  setDataHubBrowserBridge,
  withDataHubBrowserContext,
} from '../../../src/services/datahub/browserBridge.js';
import { normalizeToolResult } from '../../../src/utils/toolResult.js';

const dataUrl =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aD1sAAAAASUVORK5CYII=';
afterEach(() => setDataHubBrowserBridge(null));

describe('DataHub screenshot tool', () => {
  it('returns an image content block to the agent rather than JSON-encoding the screenshot', async () => {
    const command = vi.fn(async () => ({
      kind: 'screenshot',
      screenshot_id: 'capture-1',
      mimeType: 'image/png',
      dataUrl,
      url: 'https://example.com',
      title: 'Example',
      width: 1,
      height: 1,
      viewportWidth: 1,
      viewportHeight: 1,
    }));
    setDataHubBrowserBridge({ command, execute: vi.fn() });
    const result = await withDataHubBrowserContext('chat-a', undefined, () =>
      new DataHubBrowserTool().invoke({
        type: 'tool_call',
        name: 'datahub_browser',
        id: 'screenshot-1',
        args: { action: 'screenshot' },
      })
    );
    expect(result.getType()).toBe('tool');
    expect(result.content).toEqual([
      { type: 'text', text: expect.stringContaining('Screenshot of the current browser viewport') },
      { type: 'image_url', image_url: { url: dataUrl } },
    ]);
    expect(result.content[0].text).toContain('screenshot_id=capture-1');
    expect(command).toHaveBeenCalledWith('chat-a', { action: 'screenshot' }, undefined);
    expect(normalizeToolResult(result)).toContain('https://example.com');
    expect(normalizeToolResult(result)).not.toContain('base64');
    expect(normalizeToolResult(result.content)).not.toContain('base64');
  });
  it('returns visual evidence and the next coordinate reference after a native action', async () => {
    setDataHubBrowserBridge({
      command: vi.fn(async () => ({
        kind: 'visual_result',
        snapshot: { snapshot_id: 'dom-after', nodes: [] },
        screenshot: {
          kind: 'screenshot',
          screenshot_id: 'after-action',
          dataUrl,
          url: 'https://example.com',
          width: 800,
          height: 600,
          viewportWidth: 1000,
          viewportHeight: 750,
        },
      })),
      execute: vi.fn(),
    });
    const result = await withDataHubBrowserContext('chat-a', undefined, () =>
      new DataHubBrowserTool().invoke({
        action: 'mouse_click',
        screenshot_id: 'before',
        x: 10,
        y: 20,
      })
    );
    expect(result[0].text).toContain('screenshot_id=after-action');
    expect(result[0].text).toContain('dom-after');
    expect(result[0].text).not.toContain('base64');
    expect(result[1]).toEqual({ type: 'image_url', image_url: { url: dataUrl } });
  });
  it('keeps structured DOM snapshots as JSON text', async () => {
    setDataHubBrowserBridge({
      command: vi.fn(async () => ({ snapshot_id: 's1', nodes: [] })),
      execute: vi.fn(),
    });
    const result = await withDataHubBrowserContext('chat-a', undefined, () =>
      new DataHubBrowserTool().invoke({ action: 'snapshot' })
    );
    expect(JSON.parse(result)).toEqual({ snapshot_id: 's1', nodes: [] });
  });
  it('rejects invalid capture results rather than presenting an empty image', async () => {
    setDataHubBrowserBridge({ command: vi.fn(async () => ({})), execute: vi.fn() });
    await expect(
      withDataHubBrowserContext('chat-a', undefined, () =>
        new DataHubBrowserTool().invoke({ action: 'screenshot' })
      )
    ).rejects.toThrow('valid PNG screenshot');
  });
});

describe('native browser command protocol', () => {
  it('accepts screenshot coordinates and bounded keyboard shortcuts', () => {
    expect(
      BrowserCommandSchema.parse({
        action: 'mouse_drag',
        screenshot_id: 's1',
        x: 1,
        y: 2,
        end_x: 30,
        end_y: 40,
      }).action
    ).toBe('mouse_drag');
    expect(
      BrowserCommandSchema.parse({ action: 'press_key', key: 'a', modifiers: ['Meta'] }).modifiers
    ).toEqual(['Meta']);
  });
  it('rejects malformed coordinates, unknown modifiers and oversized input', () => {
    for (const input of [
      { action: 'mouse_click', x: NaN },
      { action: 'mouse_move', x: -1 },
      { action: 'mouse_drag', end_y: Infinity },
      { action: 'press_key', key: 'a', modifiers: ['Shell'] },
      { action: 'type_text', value: 'x'.repeat(10001) },
    ])
      expect(BrowserCommandSchema.safeParse(input).success).toBe(false);
  });
});

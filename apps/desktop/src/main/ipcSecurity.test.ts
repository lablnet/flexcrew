import { describe, expect, it, vi } from 'vitest';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

vi.mock('electron', () => ({}));
const { AGENT_OVERLAY_ALLOWED_CHANNELS, CAPTURE_ALLOWED_CHANNELS, CHAT_WINDOW_ALLOWED_CHANNELS, CREW_ALLOWED_CHANNELS, isChannelAllowedForScope, isFrameUrlTrusted, assertApplicationSender, trustApplicationContents } = await import('./ipcSecurity.js');
const { REGION_OVERLAY_URL } = await import('./capture/regionOverlayPage.js');
const { AGENT_OVERLAY_URL } = await import('./browser/agentOverlayPage.js');

/** Channels a preload file invokes, read from its source. */
function invokedChannels(file: string): string[] {
  const source = readFileSync(fileURLToPath(new URL(`../preload/${file}`, import.meta.url)), 'utf8');
  return [...new Set([...source.matchAll(/ipcRenderer\.invoke\(\s*'([^']+)'/g)].map(match => match[1]!))].sort();
}

describe('IPC trust scopes', () => {
  it('the screenshot overlay may only report a region or cancel', () => {
    expect([...CAPTURE_ALLOWED_CHANNELS].sort()).toEqual(['capture:region-cancel', 'capture:region-done']);
    for (const channel of ['capture:region', 'capture:source', 'capture:list-sources', 'agent:send-message', 'files:write', 'terminal:run', 'settings:get', 'agent:approve']) {
      expect(isChannelAllowedForScope('capture', channel)).toBe(false);
    }
    expect(isChannelAllowedForScope('capture', 'capture:region-done')).toBe(true);
    expect(isChannelAllowedForScope('capture', undefined)).toBe(false);
  });

  it('the layer above the browser page may only ask for control', () => {
    expect([...AGENT_OVERLAY_ALLOWED_CHANNELS]).toEqual(['agent-overlay:take-control']);
    for (const channel of ['datahub:browser-control', 'datahub:browser-open', 'agent:send-message', 'agent:approve', undefined]) {
      expect(isChannelAllowedForScope('agent-overlay', channel)).toBe(false);
    }
  });

  it('the overlay and Crew preloads invoke exactly their allowlists', () => {
    expect(invokedChannels('capture.ts')).toEqual([...CAPTURE_ALLOWED_CHANNELS].sort());
    expect(invokedChannels('agentOverlay.ts')).toEqual([...AGENT_OVERLAY_ALLOWED_CHANNELS].sort());
    expect(invokedChannels('crew.ts')).toEqual([...CREW_ALLOWED_CHANNELS].sort());
    expect(invokedChannels('chatWindow.ts')).toEqual([...CHAT_WINDOW_ALLOWED_CHANNELS].sort());
  });

  it('a chat window can only use its own chat: it cannot open windows, other chats, files or the terminal', () => {
    for (const channel of ['chat-window:open', 'beside:open', 'beside:send', 'agent:send-message', 'agent:switch-session', 'files:write', 'terminal:run', 'settings:get', 'capture:source']) {
      expect(isChannelAllowedForScope('chat-window', channel)).toBe(false);
    }
    expect(isChannelAllowedForScope('chat-window', 'chat-window:send')).toBe(true);
    expect(isChannelAllowedForScope('chat-window', undefined)).toBe(false);
    for (const channel of CHAT_WINDOW_ALLOWED_CHANNELS) expect(isChannelAllowedForScope('crew', channel)).toBe(false);
  });

  it('the Crew cannot take screenshots, write files or run commands', () => {
    for (const channel of ['capture:region', 'capture:source', 'files:write', 'files:open', 'terminal:run', 'capture:region-done']) {
      expect(isChannelAllowedForScope('crew', channel)).toBe(false);
    }
  });

  it('unknown senders may call nothing', () => {
    expect(isChannelAllowedForScope(null, 'capture:region-done')).toBe(false);
    expect(isChannelAllowedForScope(null, 'settings:get')).toBe(false);
  });
});

describe('isFrameUrlTrusted', () => {
  it('trusts bundled pages and the dev origin, not a page the window was sent to', () => {
    expect(isFrameUrlTrusted('file:///app/out/renderer/index.html')).toBe(true);
    expect(isFrameUrlTrusted('http://localhost:5173/', 'http://localhost:5173')).toBe(true);
    for (const url of [undefined, '', 'https://evil.example/', 'about:blank', 'http://localhost:5173/']) expect(isFrameUrlTrusted(url)).toBe(false);
    // Only the two overlays may show a page built in memory.
    expect(isFrameUrlTrusted('data:text/html,<p>overlay</p>', undefined, 'agent-overlay')).toBe(true);
    expect(isFrameUrlTrusted('data:text/html,<p>overlay</p>', undefined, 'capture')).toBe(true);
    for (const scope of ['application', 'crew', 'chat-window', null] as const) expect(isFrameUrlTrusted('data:text/html,<p>x</p>', undefined, scope)).toBe(false);
    expect(isFrameUrlTrusted('https://evil.example/', undefined, 'capture')).toBe(false);
  });
});

describe('assertApplicationSender and the screenshot overlay', () => {
  it('accepts the overlay only on its own page, and only for its own two channels', () => {
    const c: { id: number; mainFrame?: unknown; once: () => unknown } = { id: 901, once: () => c };
    trustApplicationContents(c as never, 'capture');
    const frame = {};
    c.mainFrame = frame;
    const from = (url: string) => ({ sender: c, senderFrame: Object.assign(frame, { url }) }) as never;
    expect(() => assertApplicationSender(from(REGION_OVERLAY_URL), 'capture:region-done')).not.toThrow();
    expect(() => assertApplicationSender(from('data:text/html,other'), 'capture:region-done')).toThrow(/application pages/);
    expect(() => assertApplicationSender(from(REGION_OVERLAY_URL), 'files:write')).toThrow(/not available/);
  });

  it('accepts the layer above the browser page only on its own page, and only to ask for control', () => {
    const c: { id: number; mainFrame?: unknown; once: () => unknown } = { id: 902, once: () => c };
    trustApplicationContents(c as never, 'agent-overlay');
    const frame = {};
    c.mainFrame = frame;
    const from = (url: string) => ({ sender: c, senderFrame: Object.assign(frame, { url }) }) as never;
    expect(() => assertApplicationSender(from(AGENT_OVERLAY_URL), 'agent-overlay:take-control')).not.toThrow();
    for (const url of ['data:text/html,other', REGION_OVERLAY_URL, 'file:///app/out/renderer/index.html']) {
      expect(() => assertApplicationSender(from(url), 'agent-overlay:take-control')).toThrow(/application pages/);
    }
    expect(() => assertApplicationSender(from(AGENT_OVERLAY_URL), 'agent:send-message')).toThrow(/not available/);
  });
});

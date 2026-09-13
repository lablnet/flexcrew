import { describe, expect, it, vi } from 'vitest';
import { createAgentBrowserBridge } from './datahubAgentBridge.js';

function fake(showing: string | null) {
  return {
    isShowing: (name: string) => name === showing,
    command: vi.fn(async () => 'visible'),
    backgroundCommand: vi.fn(async () => 'background'),
    execute: vi.fn(async () => [{ from: 'visible' }]),
    backgroundExecute: vi.fn(async () => [{ from: 'background' }]),
  };
}

describe('createAgentBrowserBridge', () => {
  it('uses the visible page while the pane shows the chat', async () => {
    const service = fake('a');
    const bridge = createAgentBrowserBridge(service);
    expect(await bridge.command('a', { action: 'snapshot' })).toBe('visible');
    expect(service.backgroundCommand).not.toHaveBeenCalled();
  });

  it('works out of view for a chat the pane is not showing', async () => {
    const service = fake('a');
    const bridge = createAgentBrowserBridge(service);
    expect(await bridge.command('b', { action: 'snapshot' })).toBe('background');
    expect(service.command).not.toHaveBeenCalled();
  });

  it('runs a saved template in view while the pane shows the chat, and out of view otherwise', async () => {
    const shown = fake('a');
    expect(await createAgentBrowserBridge(shown).execute('a', [])).toEqual([{ from: 'visible' }]);
    expect(shown.backgroundExecute).not.toHaveBeenCalled();
    const hidden = fake(null);
    expect(await createAgentBrowserBridge(hidden).execute('a', [])).toEqual([{ from: 'background' }]);
    expect(hidden.execute).not.toHaveBeenCalled();
  });
});

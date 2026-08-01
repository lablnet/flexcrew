import { describe, expect, it, vi } from 'vitest';
import { createAgentBrowserBridge } from './datahubAgentBridge.js';

function fake(showing: string | null) {
  return {
    isShowing: (name: string) => name === showing,
    command: vi.fn(async () => 'visible'),
    backgroundCommand: vi.fn(async () => 'background'),
    execute: vi.fn(async () => []),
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

  it('passes templates straight through', async () => {
    const service = fake(null);
    await createAgentBrowserBridge(service).execute('a', []);
    expect(service.execute).toHaveBeenCalledWith('a', [], undefined);
  });
});

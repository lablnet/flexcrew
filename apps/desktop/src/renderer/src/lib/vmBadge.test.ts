import { describe, expect, it } from 'vitest';
import { chatNeededVm, vmBadge } from './vmBadge.js';

const offline = { ready: false, message: 'No VM provider is configured.' };
const ready = { ready: true, message: 'Ready' };

describe('vmBadge', () => {
  it('shows nothing while the VM is ready, in any mode', () => {
    expect(vmBadge('cowork', ready, true)).toBeNull();
    expect(vmBadge('build', ready, true)).toBeNull();
  });

  it('shows in Cowork as soon as the VM is offline, because its commands run there', () => {
    const badge = vmBadge('cowork', offline, false);
    expect(badge?.label).toBe('VM offline');
    expect(badge?.title).toContain('Cowork runs commands');
    expect(badge?.title).toContain(offline.message);
  });

  it('stays hidden in Code, Chat, Design and Diagram until something there needed the VM', () => {
    for (const mode of ['build', 'chat', 'design', 'diagram'] as const) {
      expect(vmBadge(mode, offline, false)).toBeNull();
      expect(vmBadge(mode, offline, true)?.title).toContain('A skill script in this chat needed');
    }
  });
});

describe('chatNeededVm', () => {
  it('sees a command or skill script the VM turned away', () => {
    expect(chatNeededVm([{ role: 'tool', content: 'Command: python x.py\nTier: vm-unavailable\nExit: 1' }])).toBe(true);
    expect(chatNeededVm([{ role: 'tool', content: 'Skill scripts require a verified native VM bridge; host and Docker fallbacks are disabled.' }])).toBe(true);
  });

  it('ignores the same words written by the user or the assistant', () => {
    expect(chatNeededVm([
      { role: 'user', content: 'what does Tier: vm-unavailable mean?' },
      { role: 'assistant', content: 'Tier: vm-unavailable means the VM is off.' },
      { role: 'tool', content: 'Command: ls\nTier: host\nExit: 0' },
    ])).toBe(false);
  });
});

import { describe, expect, it } from 'vitest';
import { createShortcutBinding, type GlobalShortcutPort } from './shortcutBinding.js';

function fakePort(refuse: string[] = []) {
  const held = new Map<string, () => void>();
  const port: GlobalShortcutPort = {
    register: (accelerator, onPress) => {
      if (accelerator === 'throws') throw new Error('invalid');
      if (refuse.includes(accelerator)) return false;
      held.set(accelerator, onPress);
      return true;
    },
    unregister: (accelerator) => void held.delete(accelerator),
  };
  return { port, held };
}

describe('a global shortcut from Settings', () => {
  it('registers, replaces and releases the accelerator', () => {
    const { port, held } = fakePort();
    let pressed = 0;
    const binding = createShortcutBinding(port, () => pressed++);
    binding.sync(' Alt+Space ');
    expect([...held.keys()]).toEqual(['Alt+Space']);
    held.get('Alt+Space')!();
    expect(pressed).toBe(1);
    binding.sync('Alt+Space');
    binding.sync('Control+Alt+P');
    expect([...held.keys()]).toEqual(['Control+Alt+P']);
    binding.sync('');
    expect(held.size).toBe(0);
    binding.sync('Control+Alt+P');
    binding.dispose();
    expect(held.size).toBe(0);
  });

  it('skips a shortcut that is taken or invalid', () => {
    const { port, held } = fakePort(['Command+Space']);
    const binding = createShortcutBinding(port, () => undefined);
    binding.sync('Command+Space');
    binding.sync('throws');
    expect(held.size).toBe(0);
    binding.sync('Alt+P');
    expect([...held.keys()]).toEqual(['Alt+P']);
  });
});

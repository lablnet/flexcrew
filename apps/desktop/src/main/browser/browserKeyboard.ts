import type { BrowserCommand } from '@flexcrew/core/types/datahubBrowser.js';
import { runBrowserDom } from './datahubDocument.js';
import type { BrowserInputDriver } from './browserInputDriver.js';

/** Translate a supported key into Chromium key metadata without exposing arbitrary commands. */
function keyboardKey(key: string, shift: boolean) {
  const named: Record<string, [string, number]> = {
    Enter: ['Enter', 13],
    Tab: ['Tab', 9],
    Escape: ['Escape', 27],
    Backspace: ['Backspace', 8],
    Delete: ['Delete', 46],
    ArrowLeft: ['ArrowLeft', 37],
    ArrowUp: ['ArrowUp', 38],
    ArrowRight: ['ArrowRight', 39],
    ArrowDown: ['ArrowDown', 40],
    Home: ['Home', 36],
    End: ['End', 35],
    PageUp: ['PageUp', 33],
    PageDown: ['PageDown', 34],
    Space: ['Space', 32],
  };
  if (named[key])
    return {
      key: key === 'Space' ? ' ' : key,
      code: named[key][0],
      windowsVirtualKeyCode: named[key][1],
    };
  if (/^[a-zA-Z0-9]$/.test(key))
    return {
      key: shift ? key.toUpperCase() : key.toLowerCase(),
      code: /^[0-9]$/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`,
      windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0),
    };
  throw new Error(
    'Unsupported key. Use a letter, digit, Enter, Tab, Escape, Space, arrow, or editing/navigation key.'
  );
}

/** Send a supported shortcut or insert text into the focused non-sensitive editable field. */
export async function executeBrowserKeyboard(
  command: BrowserCommand,
  driver: BrowserInputDriver
): Promise<void> {
  const { wc, expect, dispatch } = driver;
  if (command.action === 'type_text') {
    if (!command.value) throw new Error('type_text requires a non-empty value.');
    if (!(await runBrowserDom(wc, 'editable_focus')))
      throw new Error('Click a non-sensitive editable field before typing text.');
    await dispatch('Input.insertText', { text: command.value });
  } else if (command.action === 'press_key') {
    if (!command.key) throw new Error('press_key requires a key.');
    const modifiers = new Set(command.modifiers ?? []);
    const key = keyboardKey(command.key, modifiers.has('Shift'));
    const mask =
      (modifiers.has('Alt') ? 1 : 0) |
      (modifiers.has('Control') ? 2 : 0) |
      (modifiers.has('Meta') ? 4 : 0) |
      (modifiers.has('Shift') ? 8 : 0);
    await expect('keydown', { key: key.key });
    const params = { ...key, modifiers: mask };
    try {
      await dispatch(
        'Input.dispatchKeyEvent',
        {
          ...params,
          type: 'keyDown',
          // macOS does not apply its application-menu Select All accelerator to CDP keys.
          ...((mask === 2 || mask === 4) && key.code === 'KeyA' ? { commands: ['selectAll'] } : {}),
          ...(!mask || mask === 8
            ? { text: key.key.length === 1 ? key.key : key.key === 'Enter' ? '\r' : '' }
            : {}),
        },
        { type: 'keyDown', key: key.key, expires: Date.now() + 3000 }
      );
    } finally {
      // Release our key even when Stop or a manual takeover invalidates the operation.
      if (!wc.isDestroyed())
        await wc.debugger.sendCommand('Input.dispatchKeyEvent', { ...params, type: 'keyUp' });
    }
  }
}

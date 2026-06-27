/**
 * Pure keyboard shortcut parsing & matching for Push-to-Talk dictation (e.g. Alt+Space / Option+Space).
 */

export interface PushToTalkCombo {
  alt: boolean;
  ctrl: boolean;
  meta: boolean;
  shift: boolean;
  code: string;
}

const KEY_TO_CODE: Record<string, string> = {
  space: 'Space',
  spacebar: 'Space',
  ' ': 'Space',
  enter: 'Enter',
  tab: 'Tab',
  backquote: 'Backquote',
  '`': 'Backquote',
};

/** Best-effort macOS detection for resolving `CommandOrControl`; overridable for tests. */
function detectMac(): boolean {
  return typeof navigator !== 'undefined' && /mac/i.test(navigator.platform || navigator.userAgent || '');
}

/**
 * Parse a shortcut string like `"Alt+Space"`, `"Ctrl+Shift+Space"` or an Electron accelerator
 * (`CommandOrControl`/`CmdOrCtrl` → Cmd on macOS and Ctrl elsewhere, `Super` → Meta,
 * `AltGr`/`Option` → Alt) into a normalized combo.
 */
export function parsePushToTalkCombo(shortcut: string, isMac: boolean = detectMac()): PushToTalkCombo | null {
  const parts = shortcut
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return null;

  let alt = false;
  let ctrl = false;
  let meta = false;
  let shift = false;
  let code = '';

  for (const raw of parts) {
    const lower = raw.toLowerCase();
    if (lower === 'alt' || lower === 'option' || lower === 'altgr') alt = true;
    else if (lower === 'ctrl' || lower === 'control') ctrl = true;
    else if (lower === 'meta' || lower === 'cmd' || lower === 'command' || lower === 'super') meta = true;
    else if (lower === 'commandorcontrol' || lower === 'cmdorctrl') {
      if (isMac) meta = true;
      else ctrl = true;
    }
    else if (lower === 'shift') shift = true;
    else if (KEY_TO_CODE[lower]) code = KEY_TO_CODE[lower]!;
    else if (/^[a-z]$/i.test(raw)) code = `Key${raw.toUpperCase()}`;
    else if (/^[0-9]$/.test(raw)) code = `Digit${raw}`;
    else code = raw;
  }

  // Require at least one modifier so Push-to-Talk never hijacks normal typing.
  if (!code || (!alt && !ctrl && !meta)) return null;
  return { alt, ctrl, meta, shift, code };
}

export interface KeyEventLike {
  code: string;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  repeat?: boolean;
}

export function matchesPushToTalkDown(event: KeyEventLike, combo: PushToTalkCombo): boolean {
  if (event.repeat) return false;
  return (
    event.code === combo.code &&
    event.altKey === combo.alt &&
    event.ctrlKey === combo.ctrl &&
    event.metaKey === combo.meta &&
    event.shiftKey === combo.shift
  );
}

export function matchesPushToTalkUp(event: KeyEventLike, combo: PushToTalkCombo): boolean {
  if (event.code === combo.code) return true;
  if (combo.alt && (event.code === 'AltLeft' || event.code === 'AltRight')) return true;
  if (combo.ctrl && (event.code === 'ControlLeft' || event.code === 'ControlRight')) return true;
  if (combo.meta && (event.code === 'MetaLeft' || event.code === 'MetaRight')) return true;
  return false;
}

/** One composer that can be driven by the Push-to-Talk shortcut. */
export interface PushToTalkClient {
  combo: PushToTalkCombo;
  /** Whether this composer may start dictation now (enabled, visible, not already listening). */
  canStart: () => boolean;
  /** Whether this composer's field has keyboard focus; a focused composer wins over other visible ones. */
  hasFocus: () => boolean;
  onStart: () => void;
  onStop: () => void;
}

/** Minimal event target surface (window in the app, a stub in tests). */
export interface PushToTalkEventTarget {
  addEventListener: (type: string, listener: (event: Event) => void) => void;
  removeEventListener: (type: string, listener: (event: Event) => void) => void;
}

export interface PushToTalkRegistry {
  /** Register a composer; the returned function unregisters it (stopping it if it is held). */
  register: (client: PushToTalkClient) => () => void;
  /** Number of registered composers (diagnostics/tests). */
  readonly size: number;
}

type KeyEventWithDefault = KeyEventLike & { preventDefault: () => void };

/**
 * Single window-level Push-to-Talk dispatcher shared by every mounted composer.
 *
 * Exactly one key listener exists regardless of how many composers are mounted, and each
 * press is routed to one composer: the focused one if eligible, otherwise the most recently
 * registered eligible one. A composer that unregisters (unmounts, or becomes disabled) while
 * the key is held is stopped so the microphone is never left open.
 */
export function createPushToTalkRegistry(target: PushToTalkEventTarget): PushToTalkRegistry {
  const clients: PushToTalkClient[] = [];
  let held: PushToTalkClient | null = null;
  let attached = false;

  const release = () => {
    const client = held;
    held = null;
    client?.onStop();
  };

  const onKeyDown = (event: Event) => {
    const key = event as unknown as KeyEventWithDefault;
    if (held) {
      // Swallow auto-repeat of the held shortcut so it does not type into the field.
      if (key.code === held.combo.code) key.preventDefault();
      return;
    }
    const eligible = clients.filter((c) => matchesPushToTalkDown(key, c.combo) && c.canStart());
    const chosen = eligible.find((c) => c.hasFocus()) ?? eligible[eligible.length - 1];
    if (!chosen) return;
    key.preventDefault();
    held = chosen;
    chosen.onStart();
  };

  const onKeyUp = (event: Event) => {
    if (!held) return;
    if (!matchesPushToTalkUp(event as unknown as KeyEventLike, held.combo)) return;
    release();
  };

  const onBlur = () => {
    if (held) release();
  };

  const attach = () => {
    if (attached) return;
    attached = true;
    target.addEventListener('keydown', onKeyDown);
    target.addEventListener('keyup', onKeyUp);
    target.addEventListener('blur', onBlur);
  };

  const detach = () => {
    if (!attached) return;
    attached = false;
    target.removeEventListener('keydown', onKeyDown);
    target.removeEventListener('keyup', onKeyUp);
    target.removeEventListener('blur', onBlur);
  };

  return {
    register(client) {
      clients.push(client);
      attach();
      return () => {
        const index = clients.indexOf(client);
        if (index !== -1) clients.splice(index, 1);
        if (held === client) release();
        if (clients.length === 0) detach();
      };
    },
    get size() {
      return clients.length;
    },
  };
}

let windowRegistry: PushToTalkRegistry | null = null;

/** Lazily created registry bound to `window` (kept lazy so this module stays importable in Node tests). */
export function getPushToTalkRegistry(): PushToTalkRegistry {
  windowRegistry ??= createPushToTalkRegistry(window);
  return windowRegistry;
}

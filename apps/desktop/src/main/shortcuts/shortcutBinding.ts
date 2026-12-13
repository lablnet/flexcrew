/**
 * One global keyboard shortcut taken from Settings: registered with the OS, replaced when the
 * setting changes, released on quit. An invalid or taken shortcut is skipped quietly (whatever it
 * opens is still reachable inside the app). Kept free of Electron so it is tested with a fake.
 */

export interface GlobalShortcutPort {
  register(accelerator: string, onPress: () => void): boolean;
  unregister(accelerator: string): void;
}

export interface ShortcutBinding {
  /** Apply the accelerator from Settings; empty turns the shortcut off. */
  sync(accelerator: string | undefined): void;
  dispose(): void;
}

export function createShortcutBinding(port: GlobalShortcutPort, onPress: () => void): ShortcutBinding {
  let registered: string | null = null;
  const release = () => {
    if (!registered) return;
    try {
      port.unregister(registered);
    } catch {
      // Already gone.
    }
    registered = null;
  };
  return {
    sync(accelerator) {
      const next = accelerator?.trim() ?? '';
      if (next === (registered ?? '')) return;
      release();
      if (!next) return;
      try {
        if (port.register(next, onPress)) registered = next;
      } catch {
        // Invalid or conflicting accelerator.
      }
    },
    dispose: release,
  };
}

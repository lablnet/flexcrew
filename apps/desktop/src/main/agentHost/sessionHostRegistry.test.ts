import { describe, expect, it } from 'vitest';
import { SessionHostRegistry, type SessionHostLike } from './sessionHostRegistry.js';

class FakeHost implements SessionHostLike {
  name: string | undefined;
  busy = false;
  parkable = true;
  disposed = 0;
  sessionName() { return this.name; }
  processing() { return this.busy; }
  canPark() { return this.parkable; }
  stopped = 0;
  stop() { this.stopped += 1; }
  /** Specialists left working in the background, without a turn. */
  inBackground = false;
  backgroundWork() { return this.inBackground; }
  async dispose() { this.disposed += 1; }
}

function registry(maxRunning = 8) {
  const created: FakeHost[] = [];
  let changes = 0;
  const instance = new SessionHostRegistry<FakeHost>({
    create: () => { const host = new FakeHost(); created.push(host); return host; },
    maxRunning: () => maxRunning,
    onChange: () => { changes += 1; },
  });
  /** Open a chat the way the app does: ask the registry, then load the chat into the host. */
  const show = (name: string) => {
    const { host, reused } = instance.open(name);
    if (!reused) host.name = name;
    return host;
  };
  return { instance, created, show, changes: () => changes };
}

describe('SessionHostRegistry', () => {
  it('reuses the one host while chats are idle', () => {
    const { instance, created, show } = registry();
    const a = show('code-a');
    const b = show('code-b');
    expect(a).toBe(b);
    expect(created).toHaveLength(1);
    expect(instance.parked()).toEqual([]);
    expect(a.disposed).toBe(0);
  });

  it('keeps a working chat running in the background when another chat is opened', () => {
    const { instance, created, show } = registry();
    const a = show('code-a');
    a.busy = true;
    const b = show('code-b');
    expect(b).not.toBe(a);
    expect(created).toHaveLength(2);
    expect(instance.active).toBe(b);
    expect(instance.parked()).toEqual([a]);
    expect(instance.running()).toEqual(['code-a']);
    expect(instance.find('code-a')).toBe(a);
    expect(instance.find('code-b')).toBe(b);
    expect(a.disposed).toBe(0);
  });

  it('a brand-new chat also parks the working one', () => {
    const { instance, show } = registry();
    const a = show('code-a');
    a.busy = true;
    const { host, reused } = instance.open(null);
    expect(reused).toBe(false);
    expect(host).not.toBe(a);
    expect(instance.parked()).toEqual([a]);
  });

  it('opening a background chat brings its own host back instead of loading it twice', () => {
    const { instance, created, show } = registry();
    const a = show('code-a');
    a.busy = true;
    const b = show('code-b');
    const again = instance.open('code-a');
    expect(again).toEqual({ host: a, reused: true });
    expect(instance.active).toBe(a);
    expect(instance.parked()).toEqual([]);
    // The idle chat we left is released.
    expect(b.disposed).toBe(1);
    expect(created).toHaveLength(2);
  });

  it('two working chats swap places without either stopping', () => {
    const { instance, show } = registry();
    const a = show('code-a');
    a.busy = true;
    const b = show('code-b');
    b.busy = true;
    expect(instance.open('code-a').host).toBe(a);
    expect(instance.parked()).toEqual([b]);
    expect(instance.running().sort()).toEqual(['code-a', 'code-b']);
    expect(a.disposed + b.disposed).toBe(0);
  });

  it('opening the chat that is already open does nothing', () => {
    const { instance, show, changes } = registry();
    const a = show('code-a');
    a.busy = true;
    const before = changes();
    expect(instance.open('code-a')).toEqual({ host: a, reused: true });
    expect(instance.parked()).toEqual([]);
    expect(changes()).toBe(before);
  });

  it('refuses to leave a working chat that cannot run in the background', () => {
    const { instance, created, show } = registry();
    const a = show('design-a');
    a.busy = true;
    a.parkable = false;
    expect(() => instance.open('code-b')).toThrow(/cannot continue in the background/);
    expect(instance.active).toBe(a);
    expect(created).toHaveLength(1);
  });

  it('releases a background chat when its turn ends and reports it finished until opened', () => {
    const { instance, show } = registry();
    const a = show('code-a');
    a.busy = true;
    show('code-b');
    a.busy = false;
    instance.settle(a);
    expect(instance.parked()).toEqual([]);
    expect(a.disposed).toBe(1);
    expect(instance.finished()).toEqual(['code-a']);
    expect(instance.find('code-a')).toBeUndefined();
    // Opening it loads it fresh into the idle host and clears the mark.
    const { reused } = instance.open('code-a');
    expect(reused).toBe(false);
    expect(instance.finished()).toEqual([]);
  });

  it('never disposes the open chat or a chat that is still working when settled', () => {
    const { instance, show } = registry();
    const a = show('code-a');
    a.busy = true;
    const b = show('code-b');
    instance.settle(a);
    instance.settle(b);
    expect(a.disposed + b.disposed).toBe(0);
    expect(instance.parked()).toEqual([a]);
    expect(instance.finished()).toEqual([]);
  });

  it('caps how many chats may work at once', () => {
    const { instance, show } = registry(2);
    const a = show('code-a'); a.busy = true;
    const b = show('code-b'); b.busy = true;
    const c = show('code-c');
    expect(instance.canStart(c)).toBe(false);
    // A chat that is already working is not counted against itself.
    expect(instance.canStart(a)).toBe(true);
    b.busy = false;
    instance.settle(b);
    expect(instance.canStart(c)).toBe(true);
  });

  it('forgets a deleted chat', () => {
    const { instance, show } = registry();
    const a = show('code-a');
    a.busy = true;
    show('code-b');
    a.busy = false;
    instance.forget('code-a');
    expect(instance.parked()).toEqual([]);
    expect(a.disposed).toBe(1);
    expect(instance.finished()).toEqual([]);
  });

  it('reports changes so the app can refresh its indicators', () => {
    const { instance, show, changes } = registry();
    const a = show('code-a');
    a.busy = true;
    const before = changes();
    show('code-b');
    a.busy = false;
    instance.settle(a);
    instance.acknowledge('code-a');
    expect(changes()).toBeGreaterThanOrEqual(before + 3);
  });

  describe('a chat shown beside the open one', () => {
    /** Show a chat beside the open one the way the app does. */
    const besideOf = (instance: SessionHostRegistry<FakeHost>, name: string) => {
      const { host, reused } = instance.openBeside(name);
      if (!reused) host.name = name;
      return host;
    };

    it('gets its own host and leaves the open chat alone', () => {
      const { instance, created, show } = registry();
      const a = show('code-a');
      const b = besideOf(instance, 'code-b');
      expect(b).not.toBe(a);
      expect(instance.active).toBe(a);
      expect(instance.beside).toBe(b);
      expect(instance.isBeside(b)).toBe(true);
      expect(instance.find('code-b')).toBe(b);
      expect(created).toHaveLength(2);
      expect(instance.parked()).toEqual([]);
      expect(instance.openBeside('code-b').reused).toBe(true);
    });

    it('refuses to show the open chat beside itself', () => {
      const { instance, show } = registry();
      show('code-a');
      expect(() => instance.openBeside('code-a')).toThrow(/already open/);
    });

    it('counts toward the cap on working chats, and settling it does not release it', () => {
      const { instance, show } = registry(2);
      const a = show('code-a');
      const b = besideOf(instance, 'code-b');
      a.busy = true;
      b.busy = true;
      expect(instance.running().sort()).toEqual(['code-a', 'code-b']);
      expect(instance.canStart(b)).toBe(true);
      b.busy = false;
      instance.settle(b);
      expect(instance.beside).toBe(b);
      expect(b.disposed).toBe(0);
      expect(instance.finished()).toEqual([]);
    });

    it('closing releases an idle chat and keeps a working one going in the background', () => {
      const { instance, show } = registry();
      show('code-a');
      const idle = besideOf(instance, 'code-b');
      instance.closeBeside();
      expect(instance.beside).toBeUndefined();
      expect(idle.disposed).toBe(1);
      const working = besideOf(instance, 'code-c');
      working.busy = true;
      instance.closeBeside();
      expect(working.disposed).toBe(0);
      expect(instance.parked()).toEqual([working]);
      // Showing it again brings the same host back instead of loading the chat twice.
      const again = instance.openBeside('code-c');
      expect(again).toEqual({ host: working, reused: true });
      expect(instance.parked()).toEqual([]);
    });

    it('showing another chat beside replaces the first', () => {
      const { instance, show } = registry();
      show('code-a');
      const first = besideOf(instance, 'code-b');
      const second = besideOf(instance, 'code-c');
      expect(instance.beside).toBe(second);
      expect(first.disposed).toBe(1);
    });

    it('opening it as the main chat promotes its host and releases or parks the chat it replaces', () => {
      const { instance, show } = registry();
      const a = show('code-a');
      const b = besideOf(instance, 'code-b');
      const opened = instance.open('code-b');
      expect(opened).toEqual({ host: b, reused: true });
      expect(instance.active).toBe(b);
      expect(instance.beside).toBeUndefined();
      expect(a.disposed).toBe(1);

      const { instance: second, show: showSecond } = registry();
      const working = showSecond('code-a');
      working.busy = true;
      const beside = besideOf(second, 'code-b');
      second.open('code-b');
      expect(second.active).toBe(beside);
      expect(second.parked()).toEqual([working]);
      expect(working.disposed).toBe(0);
    });

    it('refuses to promote while the open chat works and cannot run in the background', () => {
      const { instance, show } = registry();
      const a = show('code-a');
      const b = besideOf(instance, 'code-b');
      a.busy = true;
      a.parkable = false;
      expect(() => instance.open('code-b')).toThrow(/cannot continue in the background/);
      expect(instance.active).toBe(a);
      expect(instance.beside).toBe(b);
    });

    it('moves a chat that works in the background into the beside slot', () => {
      const { instance, show } = registry();
      const a = show('code-a');
      a.busy = true;
      show('code-b');
      expect(instance.parked()).toEqual([a]);
      const moved = instance.openBeside('code-a');
      expect(moved).toEqual({ host: a, reused: true });
      expect(instance.parked()).toEqual([]);
      expect(instance.beside).toBe(a);
    });

    it('forgets a deleted chat', () => {
      const { instance, show } = registry();
      show('code-a');
      const b = besideOf(instance, 'code-b');
      instance.forget('code-b');
      expect(instance.beside).toBeUndefined();
      expect(b.disposed).toBe(1);
    });
  });

  describe('a chat shown in its own window', () => {
    const windowOf = (instance: SessionHostRegistry<FakeHost>, name: string) => {
      const { host, reused } = instance.openDetached(name);
      if (!reused) host.name = name;
      return host;
    };

    it('gets its own host, which the main window cannot open as well', () => {
      const { instance, created, show } = registry();
      const a = show('code-a');
      const b = windowOf(instance, 'code-b');
      expect(b).not.toBe(a);
      expect(created).toHaveLength(2);
      expect(instance.isDetached(b)).toBe(true);
      expect(instance.detached('code-b')).toBe(b);
      expect(instance.find('code-b')).toBe(b);
      expect(() => instance.open('code-b')).toThrow(/own window/);
      expect(() => instance.openBeside('code-b')).toThrow(/own window/);
      expect(instance.openDetached('code-b')).toEqual({ host: b, reused: true });
    });

    it('cannot show the chat the main window has open', () => {
      const { instance, show } = registry();
      show('code-a');
      expect(() => instance.openDetached('code-a')).toThrow(/another chat/);
    });

    it('counts toward the cap and is never released by settling', () => {
      const { instance, show } = registry(2);
      const a = show('code-a');
      const b = windowOf(instance, 'code-b');
      a.busy = true;
      b.busy = true;
      expect(instance.running().sort()).toEqual(['code-a', 'code-b']);
      b.busy = false;
      instance.settle(b);
      expect(b.disposed).toBe(0);
      expect(instance.detached('code-b')).toBe(b);
      expect(instance.finished()).toEqual([]);
    });

    it('takes over the host of a chat that was beside or working in the background', () => {
      const { instance, show } = registry();
      const a = show('code-a');
      const beside = (() => { const { host, reused } = instance.openBeside('code-b'); if (!reused) host.name = 'code-b'; return host; })();
      expect(instance.besideName()).toBe('code-b');
      expect(instance.openDetached('code-b')).toEqual({ host: beside, reused: true });
      expect(instance.beside).toBeUndefined();
      expect(instance.besideName()).toBeUndefined();

      a.busy = true;
      show('code-c');
      expect(instance.parked()).toEqual([a]);
      expect(instance.openDetached('code-a')).toEqual({ host: a, reused: true });
      expect(instance.parked()).toEqual([]);
    });

    it('closing the window releases an idle chat and keeps a working one going in the background', () => {
      const { instance, show } = registry();
      show('code-a');
      const idle = windowOf(instance, 'code-b');
      instance.closeDetached('code-b');
      expect(idle.disposed).toBe(1);
      expect(instance.detached('code-b')).toBeUndefined();
      const working = windowOf(instance, 'code-c');
      working.busy = true;
      instance.closeDetached('code-c');
      expect(working.disposed).toBe(0);
      expect(instance.parked()).toEqual([working]);
      // The chat can be opened in the main window again, with the same host.
      expect(instance.open('code-c')).toEqual({ host: working, reused: true });
    });

    it('forgets a deleted chat', () => {
      const { instance, show } = registry();
      show('code-a');
      const b = windowOf(instance, 'code-b');
      instance.forget('code-b');
      expect(b.disposed).toBe(1);
      expect(instance.detached('code-b')).toBeUndefined();
    });
  });

  it('knows which chat is beside before its host has loaded it', () => {
    const { instance, show } = registry();
    show('code-a');
    instance.openBeside('code-b');
    expect(instance.besideName()).toBe('code-b');
    expect(instance.find('code-b')).toBe(instance.beside);
    instance.closeBeside();
    expect(instance.besideName()).toBeUndefined();
  });

  it('reports a chat whose turn ended before it was left as finished, until it is opened', () => {
    const { instance, show } = registry();
    show('code-a');
    show('code-b');
    instance.markFinished('code-a');
    expect(instance.finished()).toEqual(['code-a']);
    instance.markFinished('code-b');
    expect(instance.finished()).toEqual(['code-a']);
    show('code-a');
    expect(instance.finished()).toEqual([]);
  });

  it('lists hosts that show a chat beside the open one or in a window, and every host it holds', () => {
    const { instance, show } = registry();
    const open = show('code-a');
    const beside = instance.openBeside('code-b').host;
    beside.name = 'code-b';
    const windowed = instance.openDetached('code-c').host;
    windowed.name = 'code-c';
    expect(instance.secondary()).toEqual([beside, windowed]);
    expect(instance.all()).toEqual([open, beside, windowed]);
    instance.closeDetached('code-c');
    expect(instance.secondary()).toEqual([beside]);
  });

  it('keeps a working window chat in the background when its window closes, and never leaves two hosts for one chat', () => {
    const { instance, show } = registry();
    show('code-a');
    const windowed = instance.openDetached('code-c').host;
    windowed.name = 'code-c';
    windowed.busy = true;
    instance.closeDetached('code-c');
    expect(instance.parked()).toEqual([windowed]);
    // A second, idle host for the same chat that ends up parked releases the old idle one instead of replacing it silently.
    const again = instance.openDetached('code-c').host;
    expect(again).toBe(windowed);
    windowed.busy = false;
    instance.closeDetached('code-c');
    expect(windowed.disposed).toBe(1);
  });

  it('stops and releases a working window chat that cannot continue in the background, instead of leaving it running unseen', () => {
    const { instance, show } = registry();
    show('code-a');
    const windowed = instance.openDetached('code-c').host;
    windowed.name = 'code-c';
    windowed.busy = true;
    windowed.parkable = false;
    instance.closeDetached('code-c');
    expect(windowed.stopped).toBe(1);
    expect(windowed.disposed).toBe(1);
    expect(instance.parked()).toEqual([]);
  });

  it('keeps the host of a chat that has work in the background, though no turn is running', () => {
    const { instance, created, show } = registry();
    const a = show('code-a');
    a.inBackground = true;
    expect(instance.running()).toEqual(['code-a']);

    // Opening another chat must not reuse the host the background work belongs to.
    const b = show('code-b');
    expect(b).not.toBe(a);
    expect(created).toHaveLength(2);
    expect(a.disposed).toBe(0);
    expect(instance.find('code-a')).toBe(a);

    // A turn ending does not release it while the work goes on; the end of the work does.
    instance.settle(a);
    expect(a.disposed).toBe(0);
    a.inBackground = false;
    instance.settle(a);
    expect(a.disposed).toBe(1);
    expect(instance.finished()).toEqual(['code-a']);
  });
});

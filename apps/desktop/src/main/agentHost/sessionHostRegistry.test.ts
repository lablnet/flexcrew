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
});

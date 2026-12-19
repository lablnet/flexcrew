import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { DesktopCaptureResult } from '@flexcrew/core/types/desktopControl.js';

/** Every native call the service made, in order; `hold` makes one method wait until released. */
const native = vi.hoisted(() => {
  const calls: string[] = [];
  const params: Array<{ method: string; params: unknown }> = [];
  const holds = new Map<string, { release: () => void; promise: Promise<void> }>();
  const api = {
    calls,
    params,
    /** False plays a helper older than app captures: it never says what it captured. */
    helperKnowsApps: true,
    hold(method: string) {
      let release!: () => void;
      const promise = new Promise<void>((resolve) => (release = resolve));
      holds.set(method, { release, promise });
      return () => {
        holds.delete(method);
        release();
      };
    },
    async call(method: string, args?: unknown): Promise<unknown> {
      calls.push(method);
      params.push({ method, params: args });
      await holds.get(method)?.promise;
      if (method === 'list_windows') {
        return [{ windowId: 'w1', pid: 42, appName: 'Notes', appId: 'com.apple.Notes', title: 'Notes', isFocused: true, bounds: { x: 0, y: 0, width: 100, height: 100 } }];
      }
      if (method === 'capture') {
        const target = (args as { target?: string } | undefined)?.target;
        return {
          mimeType: 'image/png',
          dataBase64: '',
          imageWidth: 100,
          imageHeight: 100,
          logicalBounds: { x: 0, y: 0, width: 100, height: 100 },
          scaleFactor: 1,
          ...(api.helperKnowsApps ? { capturedAs: target } : {}),
        };
      }
      return { ok: true };
    },
    reset() {
      calls.length = 0;
      params.length = 0;
      api.helperKnowsApps = true;
      holds.clear();
    },
  };
  return api;
});

vi.mock('./nativeHelperClient.js', () => ({
  NativeHelperClient: class {
    call = native.call;
    onTakeoverDetected() {}
    isBinaryPresent() {
      return true;
    }
    dispose() {}
  },
}));
vi.mock('./desktopControlHud.js', () => ({
  DesktopControlHud: class {
    show() {}
    hide() {}
    dispose() {}
  },
}));
vi.mock('./emergencyStop.js', () => ({
  EmergencyStopController: class {
    register() {}
    unregister() {}
  },
}));

const { DesktopControlService } = await import('./desktopControlService.js');

const inputEvents = () => native.calls.filter((m) => m === 'mouse_action' || m === 'keyboard_action');

async function look(service: InstanceType<typeof DesktopControlService>, chat: string): Promise<string> {
  const shot = (await service.observe(chat, { action: 'capture', target: 'display' })) as DesktopCaptureResult;
  return shot.screenshot_id;
}

describe('DesktopControlService with the device-wide lease', () => {
  let service: InstanceType<typeof DesktopControlService>;
  beforeEach(() => {
    native.reset();
    service = new DesktopControlService();
  });

  it('tells a second chat the desktop is busy and sends none of its input', async () => {
    const shot = await look(service, 'chat-a');
    await service.act('chat-a', { action: 'click', screenshot_id: shot, x: 10, y: 10, focusMode: 'background' });
    expect(inputEvents()).toHaveLength(1);

    await expect(service.act('chat-b', { action: 'type', text: 'hi', focusMode: 'background' })).rejects.toThrow(/in use by another chat/);
    await expect(service.observe('chat-b', { action: 'capture', target: 'display' })).rejects.toThrow(/in use by another chat/);
    await expect(service.accessibility('chat-b', { action: 'ax_action', refId: 'r1' })).rejects.toThrow(/in use by another chat/);
    expect(inputEvents()).toHaveLength(1);

    // At the end of chat A's turn the desktop is free again.
    await service.stop('chat-a');
    await service.act('chat-b', { action: 'type', text: 'hi', focusMode: 'background' });
    expect(inputEvents()).toHaveLength(2);
  });

  it('names a Flex Pilot run, not a chat, when the pilot holds the desktop', async () => {
    const pilot = 'flex-pilot:3f9c';
    const shot = await look(service, pilot);
    await service.act(pilot, { action: 'click', screenshot_id: shot, x: 10, y: 10, focusMode: 'background' });
    await expect(service.act('chat-b', { action: 'type', text: 'hi', focusMode: 'background' })).rejects.toThrow(/in use by Flex Pilot/);
    // A chat named like the prefix alone is still a chat.
    await service.stop(pilot);
    const chatShot = await look(service, 'flex-pilot:');
    await service.act('flex-pilot:', { action: 'click', screenshot_id: chatShot, x: 1, y: 1, focusMode: 'background' });
    await expect(service.act('chat-b', { action: 'type', text: 'hi', focusMode: 'background' })).rejects.toThrow(/in use by another chat/);
  });

  it('never runs queued input after Stop', async () => {
    const shot = await look(service, 'chat-a');
    const releaseFirst = native.hold('mouse_action');
    const first = service.act('chat-a', { action: 'click', screenshot_id: shot, x: 10, y: 10, focusMode: 'background' });
    const second = service.act('chat-a', { action: 'type', text: 'queued', focusMode: 'background' });
    await vi.waitFor(() => expect(native.calls).toContain('mouse_action'));

    await service.stop('chat-a');
    releaseFirst();
    await expect(first).rejects.toThrow(/stopped or paused/);
    await expect(second).rejects.toThrow(/stopped or paused/);
    expect(native.calls).not.toContain('keyboard_action');
  });

  it('needs a fresh screenshot after a pause', async () => {
    const before = await look(service, 'chat-a');
    await service.act('chat-a', { action: 'click', screenshot_id: before, x: 10, y: 10, focusMode: 'background' });
    await service.pause('chat-a', 'manual');
    await service.resume('chat-a');
    await expect(service.act('chat-a', { action: 'click', screenshot_id: before, x: 10, y: 10, focusMode: 'background' })).rejects.toThrow(/missing or expired/);
    const after = await look(service, 'chat-a');
    await service.act('chat-a', { action: 'click', screenshot_id: after, x: 10, y: 10, focusMode: 'background' });
    expect(inputEvents()).toHaveLength(2);
  });

  it('refuses another chat’s screenshot as if it did not exist', async () => {
    const theirs = await look(service, 'chat-b');
    await expect(service.act('chat-a', { action: 'click', screenshot_id: theirs, x: 1, y: 1, focusMode: 'background' })).rejects.toThrow(/missing or expired/);
    expect(await service.resolveTargetApp({ screenshot_id: theirs, sessionName: 'chat-a' })).toMatchObject({ appName: 'Notes' });
    expect(inputEvents()).toHaveLength(0);
  });

  it('leaves the controlling chat alone when another chat stops or pauses', async () => {
    const shot = await look(service, 'chat-a');
    await service.act('chat-a', { action: 'click', screenshot_id: shot, x: 10, y: 10, focusMode: 'background' });
    await service.pause('chat-b', 'interrupted');
    await service.stop('chat-b');
    expect(service.getState()).toMatchObject({ active: true, paused: false, sessionName: 'chat-a' });
    expect(service.lease.snapshot()?.owner.id).toBe('chat-a');
    await service.act('chat-a', { action: 'type', text: 'still mine', focusMode: 'background' });
    expect(inputEvents()).toHaveLength(2);
  });

  it('lets observation of a free desktop happen without taking the lease', async () => {
    await look(service, 'chat-b');
    expect(service.lease.snapshot()).toBeNull();
  });
});

describe('DesktopControlService aimed at one app', () => {
  let service: InstanceType<typeof DesktopControlService>;
  beforeEach(() => {
    native.reset();
    service = new DesktopControlService();
  });

  it('captures every window of the named app, menus included, even when the whole screen was asked for', async () => {
    const shot = (await service.observe('chat-a', { action: 'capture', target: 'display', appName: 'notes' })) as DesktopCaptureResult;
    const capture = native.params.find((c) => c.method === 'capture');
    expect(capture?.params).toMatchObject({ target: 'app', pid: 42, windowId: 'w1' });
    expect(shot.targetType).toBe('app');
  });

  it('keeps one window when that is what was asked', async () => {
    await service.observe('chat-a', { action: 'capture', target: 'window', appName: 'Notes' });
    expect(native.params.find((c) => c.method === 'capture')?.params).toMatchObject({ target: 'window', windowId: 'w1' });
  });

  it('captures the app front window where the helper cannot take a whole app', async () => {
    const linux = new DesktopControlService({ platform: 'linux' });
    await linux.observe('chat-a', { action: 'capture', appName: 'Notes' });
    expect(native.params.filter((c) => c.method === 'capture').map((c) => (c.params as { target: string }).target)).toEqual(['window']);
  });

  it('drops the picture of an older helper that does not know app captures, and takes the window', async () => {
    native.helperKnowsApps = false;
    const shot = (await service.observe('chat-a', { action: 'capture', appName: 'Notes' })) as DesktopCaptureResult;
    expect(native.params.filter((c) => c.method === 'capture').map((c) => (c.params as { target: string }).target)).toEqual(['app', 'window']);
    expect(shot.targetType).toBe('window');
  });

  it('captures nothing for an app that is not on screen, never the screen or the focused app', async () => {
    await expect(service.observe('chat-a', { action: 'capture', appName: 'Calendar' })).rejects.toMatchObject({ code: 'app_window_missing' });
    await expect(service.observe('chat-a', { action: 'capture', pid: 7, appName: 'Notes' })).rejects.toMatchObject({ code: 'app_window_missing' });
    expect(native.calls).not.toContain('capture');
  });

  it('refuses a process id another app now holds', async () => {
    await expect(service.observe('chat-a', { action: 'capture', pid: 42, appName: 'Calendar' })).rejects.toMatchObject({ code: 'app_window_missing' });
    expect(native.calls).not.toContain('capture');
  });

  it('sends no input aimed at an app that is not on screen', async () => {
    await expect(
      service.act('chat-a', { action: 'click', x: 10, y: 10, appName: 'Calendar', focusMode: 'background' }),
    ).rejects.toMatchObject({ code: 'app_window_missing' });
    expect(inputEvents()).toHaveLength(0);
  });

  it('reads no accessibility tree for a process another app now holds', async () => {
    await expect(service.accessibility('chat-a', { action: 'inspect_tree', pid: 42, appName: 'Calendar' })).rejects.toMatchObject({ code: 'app_window_missing' });
    expect(native.calls).not.toContain('get_ax_tree');
    await service.accessibility('chat-a', { action: 'inspect_tree', pid: 42, appName: 'Notes' });
    expect(native.calls).toContain('get_ax_tree');
  });

  it('resolves a named app exactly and never falls back to the focused one', async () => {
    expect(await service.resolveTargetApp({ appName: 'Calendar' })).toBeNull();
    expect(await service.resolveTargetApp({ appName: 'notes' })).toMatchObject({ pid: 42, appName: 'Notes' });
    expect(await service.resolveTargetApp({})).toMatchObject({ pid: 42 });
  });
});

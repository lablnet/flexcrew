import { randomUUID } from 'node:crypto';
import type {
  AccessibilityTreeResult,
  DesktopAccessibilityRequest,
  DesktopActRequest,
  DesktopActResult,
  DesktopBounds,
  DesktopCaptureResult,
  DesktopControlBridge,
  DesktopControlState,
  DesktopDisplayInfo,
  DesktopObserveRequest,
  DesktopPermissionStatus,
  DesktopWindowInfo,
} from '@flexcrew/core/types/desktopControl.js';
import { imagePixelToLogicalPoint, sameWindowGeometry } from './coordinates.js';
import { DesktopControlHud } from './desktopControlHud.js';
import { EmergencyStopController } from './emergencyStop.js';
import { NativeHelperClient } from './nativeHelperClient.js';

interface CaptureRecord {
  capture: DesktopCaptureResult;
  capturedAt: number;
}

const CAPTURE_TTL_MS = 60_000;

export class DesktopControlService implements DesktopControlBridge {
  private readonly helper = new NativeHelperClient();
  private readonly hud: DesktopControlHud;
  private readonly emergencyStop = new EmergencyStopController();
  private readonly captures = new Map<string, CaptureRecord>();
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly observers = new Set<(state: DesktopControlState) => void>();

  private state: DesktopControlState = {
    active: false,
    paused: false,
  };

  constructor() {
    this.hud = new DesktopControlHud({
      onPause: () => {
        if (this.state.sessionName) void this.pause(this.state.sessionName, 'manual');
      },
      onResume: () => {
        if (this.state.sessionName) void this.resume(this.state.sessionName);
      },
      onStop: () => {
        if (this.state.sessionName) void this.stop(this.state.sessionName);
      },
    });

    this.helper.onTakeoverDetected(() => {
      if (this.state.active && !this.state.paused && this.state.sessionName) {
        void this.pause(this.state.sessionName, 'manual');
      }
    });
  }

  subscribe(observer: (state: DesktopControlState) => void): () => void {
    this.observers.add(observer);
    return () => this.observers.delete(observer);
  }

  private publishState(): void {
    const snapshot = { ...this.state };
    for (const obs of this.observers) {
      try {
        obs(snapshot);
      } catch {
        // ignore
      }
    }
  }

  private enqueue<T>(sessionName: string, fn: () => Promise<T>): Promise<T> {
    const prev = this.queues.get(sessionName) ?? Promise.resolve();
    const next = prev.then(fn, fn);
    this.queues.set(sessionName, next);
    return next;
  }

  private assertRunnable(sessionName: string, signal?: AbortSignal): void {
    if (signal?.aborted) throw new Error('Desktop control interrupted.');
    if (this.state.paused && this.state.sessionName === sessionName) {
      throw new Error(
        `Desktop control is paused (${this.state.pauseReason ?? 'manual'}). Ask the user to resume before continuing.`
      );
    }
  }

  async isAvailable(): Promise<boolean> {
    return this.helper.isBinaryPresent();
  }

  async getPermissions(): Promise<DesktopPermissionStatus> {
    if (!this.helper.isBinaryPresent()) {
      return {
        platform: process.platform === 'win32' ? 'win32' : process.platform === 'linux' ? 'linux' : 'darwin',
        screenRecording: 'not_determined',
        accessibility: 'not_determined',
        details: 'Native helper binary not compiled yet.',
      };
    }
    const caps = await this.helper.call<{ permissions: DesktopPermissionStatus }>('get_capabilities');
    return caps.permissions;
  }

  async requestPermissions(kinds: Array<'screen' | 'accessibility'>): Promise<DesktopPermissionStatus> {
    return this.helper.call<DesktopPermissionStatus>('request_permissions', { kinds });
  }

  getState(): DesktopControlState {
    return { ...this.state };
  }

  async observe(
    sessionName: string,
    req: DesktopObserveRequest,
    signal?: AbortSignal
  ): Promise<DesktopDisplayInfo[] | DesktopWindowInfo[] | DesktopCaptureResult> {
    return this.enqueue(sessionName, async () => {
      this.assertRunnable(sessionName, signal);
      if (req.action === 'list_displays') {
        return this.helper.call<DesktopDisplayInfo[]>('list_displays');
      }
      if (req.action === 'list_windows') {
        return this.helper.call<DesktopWindowInfo[]>('list_windows', {
          includeMinimized: req.includeMinimized ?? false,
        });
      }
      return this.captureInternal(req);
    });
  }

  private async captureInternal(req: DesktopObserveRequest): Promise<DesktopCaptureResult> {
    let target = req.target;
    let windowId = req.windowId;
    if (!windowId && req.appName) {
      const windows = await this.helper.call<DesktopWindowInfo[]>('list_windows', { includeMinimized: false });
      const lower = req.appName.toLowerCase();
      const found = windows.find(
        (w) => w.appName.toLowerCase().includes(lower) || w.appId.toLowerCase().includes(lower)
      );
      if (found) windowId = found.windowId;
    }
    if (!target) {
      target = req.region ? 'region' : windowId ? 'window' : 'display';
    }

    const raw = await this.helper.call<{
      mimeType: 'image/png';
      dataBase64: string;
      imageWidth: number;
      imageHeight: number;
      logicalBounds: DesktopBounds;
      scaleFactor: number;
      windowMeta?: DesktopWindowInfo;
    }>('capture', {
      target,
      displayId: req.displayId,
      windowId,
      region: req.region,
      includeCursor: req.includeCursor ?? false,
      maxWidth: 1600,
      maxHeight: 1000,
    });

    const capture: DesktopCaptureResult = {
      kind: 'desktop_screenshot',
      screenshot_id: randomUUID(),
      mimeType: 'image/png',
      dataUrl: `data:image/png;base64,${raw.dataBase64}`,
      imageWidth: raw.imageWidth,
      imageHeight: raw.imageHeight,
      logicalBounds: raw.logicalBounds,
      scaleFactor: raw.scaleFactor,
      targetType: target,
      displayId: req.displayId,
      window: raw.windowMeta,
      capturedAt: Date.now(),
    };

    this.captures.set(capture.screenshot_id, { capture, capturedAt: Date.now() });
    if (this.captures.size > 20) {
      const oldest = this.captures.keys().next().value;
      if (oldest) this.captures.delete(oldest);
    }
    return capture;
  }

  async accessibility(
    sessionName: string,
    req: DesktopAccessibilityRequest,
    signal?: AbortSignal
  ): Promise<AccessibilityTreeResult | DesktopActResult> {
    return this.enqueue(sessionName, async () => {
      this.assertRunnable(sessionName, signal);
      if (req.action === 'inspect_tree') {
        let pid = req.pid;
        if (!pid) {
          const target = await this.resolveTargetApp({ windowId: req.windowId, appName: req.appName });
          pid = target?.pid;
        }
        if (!pid) {
          throw new Error('Specify pid, windowId, or appName to inspect accessibility tree.');
        }
        return this.helper.call<AccessibilityTreeResult>('get_ax_tree', {
          pid,
          windowId: req.windowId,
          maxDepth: req.maxDepth ?? 14,
          maxNodes: req.maxNodes ?? 350,
          filterRole: req.filterRole,
        });
      }

      if (!req.refId) throw new Error('ax_action requires refId from inspect_tree.');
      const res = await this.helper.call<{ ok: boolean; error?: string; fallbackRecommended?: boolean }>(
        'ax_action',
        {
          refId: req.refId,
          action: req.axAction ?? 'press',
          value: req.value,
        }
      );
      return {
        kind: 'desktop_action_result',
        ok: res.ok,
        appliedMode: 'ax',
        message: res.ok
          ? `Executed accessibility ${req.axAction ?? 'press'} on ${req.refId}.`
          : res.error ||
            (res.fallbackRecommended
              ? 'Accessibility action unsupported for this control; use desktop_observe + desktop_act coordinates.'
              : 'Accessibility action failed.'),
      };
    });
  }

  async resolveTargetApp(req: {
    pid?: number;
    windowId?: string;
    appName?: string;
    screenshot_id?: string;
  }): Promise<{ pid: number; appName: string; appId: string; title?: string } | null> {
    if (req.screenshot_id) {
      const cap = this.captures.get(req.screenshot_id)?.capture;
      if (cap?.window) {
        return {
          pid: cap.window.pid,
          appName: cap.window.appName,
          appId: cap.window.appId,
          title: cap.window.title,
        };
      }
    }
    const windows = await this.helper.call<DesktopWindowInfo[]>('list_windows', { includeMinimized: true });
    if (req.windowId) {
      const found = windows.find((w) => w.windowId === req.windowId);
      if (found) return { pid: found.pid, appName: found.appName, appId: found.appId, title: found.title };
    }
    if (req.pid) {
      const found = windows.find((w) => w.pid === req.pid);
      if (found) return { pid: found.pid, appName: found.appName, appId: found.appId, title: found.title };
    }
    if (req.appName) {
      const lower = req.appName.toLowerCase();
      const found = windows.find(
        (w) => w.appName.toLowerCase().includes(lower) || w.appId.toLowerCase().includes(lower)
      );
      if (found) return { pid: found.pid, appName: found.appName, appId: found.appId, title: found.title };
    }
    const focused = windows.find((w) => w.isFocused) ?? windows[0];
    return focused
      ? { pid: focused.pid, appName: focused.appName, appId: focused.appId, title: focused.title }
      : null;
  }

  async act(
    sessionName: string,
    req: DesktopActRequest,
    signal?: AbortSignal
  ): Promise<DesktopActResult> {
    return this.enqueue(sessionName, async () => {
      this.assertRunnable(sessionName, signal);

      if (req.action === 'wait') {
        await new Promise((r) => setTimeout(r, Math.min(10000, req.duration_ms ?? 1000)));
        const screenshot = await this.captureInternal({ action: 'capture', windowId: req.windowId, appName: req.appName });
        return {
          kind: 'desktop_action_result',
          ok: true,
          appliedMode: 'wait',
          message: `Waited ${req.duration_ms ?? 1000}ms.`,
          screenshot,
        };
      }

      const target = await this.resolveTargetApp({
        pid: req.pid,
        windowId: req.windowId,
        appName: req.appName,
        screenshot_id: req.screenshot_id,
      });
      const appLabel = target?.appName || req.appName || 'Desktop';

      this.state = {
        active: true,
        paused: false,
        controllingApp: appLabel,
        sessionName,
      };
      this.publishState();
      this.hud.show(appLabel, false);
      this.emergencyStop.register(() => {
        void this.pause(sessionName, 'emergency_stop');
      });
      await this.helper.call('set_takeover_watch', { enabled: true }).catch(() => {});

      const useBackground =
        req.focusMode === 'background' && process.platform === 'darwin' && Boolean(target?.pid);

      try {
        if (req.action === 'focus_app') {
          await this.helper.call('focus_app', {
            pid: target?.pid ?? req.pid,
            appName: req.appName ?? target?.appName,
            windowId: req.windowId,
          });
          const screenshot = await this.captureInternal({
            action: 'capture',
            windowId: req.windowId,
            appName: req.appName ?? target?.appName,
          });
          return {
            kind: 'desktop_action_result',
            ok: true,
            appliedMode: 'foreground',
            message: `Focused ${appLabel}.`,
            targetApp: target ? { ...target, windowId: req.windowId } : undefined,
            screenshot,
          };
        }

        const isMouse = [
          'click',
          'double_click',
          'triple_click',
          'right_click',
          'middle_click',
          'mouse_move',
          'mouse_down',
          'mouse_up',
          'mouse_drag',
          'scroll',
        ].includes(req.action);

        if (isMouse) {
          if (!req.screenshot_id) {
            throw new Error('Mouse actions require screenshot_id from desktop_observe.');
          }
          const rec = this.captures.get(req.screenshot_id);
          if (!rec || Date.now() - rec.capturedAt > CAPTURE_TTL_MS) {
            throw new Error('screenshot_id is missing or expired. Take a fresh screenshot first.');
          }
          if (rec.capture.window) {
            const windows = await this.helper.call<DesktopWindowInfo[]>('list_windows', { includeMinimized: true });
            const liveWin = windows.find((w) => w.windowId === rec.capture.window?.windowId);
            if (liveWin && !sameWindowGeometry(liveWin.bounds, rec.capture.window.bounds)) {
              throw new Error('Target window moved or resized since capture. Take a fresh screenshot.');
            }
          }
          if (req.x === undefined || req.y === undefined) {
            throw new Error('Mouse action requires x and y coordinates.');
          }
          const start = imagePixelToLogicalPoint(
            req.x,
            req.y,
            rec.capture.imageWidth,
            rec.capture.imageHeight,
            rec.capture.logicalBounds
          );
          const end =
            req.action === 'mouse_drag'
              ? imagePixelToLogicalPoint(
                  req.end_x ?? req.x,
                  req.end_y ?? req.y,
                  rec.capture.imageWidth,
                  rec.capture.imageHeight,
                  rec.capture.logicalBounds
                )
              : start;

          if (!useBackground && target?.pid) {
            await this.helper.call('focus_app', { pid: target.pid, windowId: req.windowId }).catch(() => {});
            await new Promise((r) => setTimeout(r, 180));
          }

          const mouseRes = await this.helper.call<{ ok: boolean; error?: string }>('mouse_action', {
            type: req.action.replace('mouse_', ''),
            x: start.x,
            y: start.y,
            endX: end.x,
            endY: end.y,
            deltaX: req.delta_x,
            deltaY: req.delta_y,
            pid: target?.pid,
            targetMode: useBackground ? 'background' : 'foreground',
          });
          if (!mouseRes.ok && mouseRes.error) {
            throw new Error(mouseRes.error);
          }
        } else {
          if (!useBackground && target?.pid) {
            await this.helper.call('focus_app', { pid: target.pid, windowId: req.windowId }).catch(() => {});
            await new Promise((r) => setTimeout(r, 180));
          }
          const kbRes = await this.helper.call<{ ok: boolean; blockedSecureField?: boolean; error?: string }>(
            'keyboard_action',
            {
              type: req.action,
              text: req.text,
              key: req.key,
              modifiers: req.modifiers,
              pid: target?.pid,
              targetMode: useBackground ? 'background' : 'foreground',
            }
          );
          if (kbRes.blockedSecureField) {
            await this.pause(sessionName, 'secure_field');
            throw new Error(
              '[PAUSED] Focused input is a secure password field. Ask the user to enter credentials manually.'
            );
          }
          if (!kbRes.ok && kbRes.error) {
            throw new Error(kbRes.error);
          }
        }

        await new Promise((r) => setTimeout(r, 150));
        this.assertRunnable(sessionName, signal);

        const screenshot = await this.captureInternal({
          action: 'capture',
          windowId: req.windowId,
          appName: target?.appName ?? req.appName,
        });
        return {
          kind: 'desktop_action_result',
          ok: true,
          appliedMode: useBackground ? 'background' : 'foreground',
          message: `Completed ${req.action} on ${appLabel}.`,
          targetApp: target ? { ...target, windowId: req.windowId } : undefined,
          screenshot,
        };
      } finally {
        await this.helper.call('set_takeover_watch', { enabled: false }).catch(() => {});
        if (req.action === 'mouse_down') {
          // Leave explicit mouse_down held only if not aborted
          if (signal?.aborted || this.state.paused) {
            await this.helper.call('mouse_action', { type: 'up', x: 0, y: 0 }).catch(() => {});
          }
        }
      }
    });
  }

  async pause(sessionName: string, reason: DesktopControlState['pauseReason']): Promise<void> {
    this.state = {
      ...this.state,
      active: true,
      paused: true,
      pauseReason: reason ?? 'manual',
      sessionName,
    };
    this.publishState();
    this.hud.show(this.state.controllingApp || 'Desktop', true);
    await this.helper.call('set_takeover_watch', { enabled: false }).catch(() => {});
  }

  async resume(sessionName: string): Promise<void> {
    this.state = {
      ...this.state,
      paused: false,
      pauseReason: undefined,
      sessionName,
    };
    this.publishState();
    if (this.state.controllingApp) {
      this.hud.show(this.state.controllingApp, false);
    }
  }

  async stop(_sessionName: string): Promise<void> {
    this.state = { active: false, paused: false };
    this.publishState();
    this.hud.hide();
    this.emergencyStop.unregister();
    await this.helper.call('set_takeover_watch', { enabled: false }).catch(() => {});
  }

  dispose(): void {
    this.emergencyStop.unregister();
    this.hud.dispose();
    this.helper.dispose();
  }
}

export const desktopControlService = new DesktopControlService();

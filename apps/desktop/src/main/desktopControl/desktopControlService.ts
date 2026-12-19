import { randomUUID } from 'node:crypto';
import { DesktopLease, type LeaseGrant, type LeaseOwner } from '@flexcrew/core/services/desktopControl/desktopLease.js';
import {
  offAppMessage,
  offAppPoint,
  type ScreenPointXY,
  type StackedWindow,
} from '@flexcrew/core/services/desktopControl/clickGuard.js';
import {
  AppWindowMissingError,
  namesAnApp,
  resolveAppWindows,
  type AppWindowQuery,
} from '@flexcrew/core/services/desktopControl/appWindows.js';
import { assertPrivateCapability, privacyConfiguration } from '@flexcrew/core/services/privacy/runtime.js';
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
import { isPilotOwnerId } from '@flexcrew/core/services/flexPilot/product.js';
import { executeDesktopAct, type ResolvedTargetApp } from './actionExecutor.js';
import { CaptureRegistry } from './captureRegistry.js';
import { DesktopControlHud } from './desktopControlHud.js';
import { EmergencyStopController } from './emergencyStop.js';
import { NativeHelperClient } from './nativeHelperClient.js';

/**
 * The lease owner a caller acts as: a Flex Pilot run (its host-made
 * `flex-pilot:` id), otherwise a chat's desktop tools.
 */
function chatOwner(sessionName: string): LeaseOwner {
  return { id: sessionName, kind: isPilotOwnerId(sessionName) ? 'pilot' : 'chat' };
}

/** What the native helper answers for a capture. */
interface HelperCapture {
  mimeType: 'image/png';
  dataBase64: string;
  imageWidth: number;
  imageHeight: number;
  logicalBounds: DesktopBounds;
  scaleFactor: number;
  windowMeta?: DesktopWindowInfo;
  /** What the helper really captured; absent in helpers older than app captures. */
  capturedAs?: string;
}

export class DesktopControlService implements DesktopControlBridge {
  /**
   * The one device-wide lease on mouse and keyboard. Chats acquire it through
   * `act`; Flex Pilot and calls use the same instance, so only one of them
   * drives the desktop at a time.
   */
  readonly lease = new DesktopLease();
  private readonly helper = new NativeHelperClient();
  private readonly hud: DesktopControlHud;
  private readonly emergencyStop = new EmergencyStopController();
  private readonly captures = new CaptureRegistry();
  private readonly queues = new Map<string, Promise<unknown>>();
  private readonly observers = new Set<(state: DesktopControlState) => void>();

  private state: DesktopControlState = {
    active: false,
    paused: false,
  };

  /** Every window of an app in one picture needs the macOS helper; elsewhere an app is its front window. */
  private readonly capturesWholeApps: boolean;

  constructor(options: { platform?: NodeJS.Platform } = {}) {
    this.capturesWholeApps = (options.platform ?? process.platform) === 'darwin';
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

  /** The lease for `sessionName`, or an error naming who has the desktop. */
  private acquireFor(sessionName: string): LeaseGrant {
    const answer = this.lease.acquire(chatOwner(sessionName));
    if (!answer.ok) throw new Error(answer.busy.message);
    return answer.grant;
  }

  /** Refuse to look at the screen while another owner drives it. */
  private assertMayObserve(sessionName: string): void {
    const answer = this.lease.mayObserve(chatOwner(sessionName));
    if (!answer.ok) throw new Error(answer.busy.message);
  }

  /**
   * Throws unless work for `sessionName` may run now. With a `grant`, also
   * when Stop, pause or takeover ended it after the work was queued.
   */
  private assertRunnable(sessionName: string, signal?: AbortSignal, grant?: LeaseGrant): void {
    assertPrivateCapability('Desktop computer use');
    if (signal?.aborted) throw new Error('Desktop control interrupted.');
    if (grant) this.lease.assertCurrent(grant);
    if (this.state.paused && this.state.sessionName === sessionName) {
      throw new Error(
        `Desktop control is paused (${this.state.pauseReason ?? 'manual'}). Ask the user to resume before continuing.`
      );
    }
  }

  async isAvailable(): Promise<boolean> {
    if (privacyConfiguration().privateMode) return false;
    return this.helper.isBinaryPresent();
  }

  /** The app whose window has focus, or null (no helper, private mode, or none focused). */
  async focusedApp(): Promise<string | null> {
    if (!(await this.isAvailable())) return null;
    const windows = await this.helper.call<DesktopWindowInfo[]>('list_windows', { includeMinimized: false });
    return windows.find((w) => w.isFocused)?.appName ?? null;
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
      this.assertMayObserve(sessionName);
      if (req.action === 'list_displays') {
        return this.helper.call<DesktopDisplayInfo[]>('list_displays');
      }
      if (req.action === 'list_windows') {
        return this.helper.call<DesktopWindowInfo[]>('list_windows', {
          includeMinimized: req.includeMinimized ?? false,
        });
      }
      return this.captureInternal(req, sessionName);
    });
  }

  private async captureInternal(req: DesktopObserveRequest, owner: string): Promise<DesktopCaptureResult> {
    let target: DesktopCaptureResult['targetType'] | undefined = req.target;
    let windowId = req.windowId;
    let pid: number | undefined;
    const query: AppWindowQuery = { windowId: req.windowId, pid: req.pid, appName: req.appName };
    // A capture that names an app shows only that app, or nothing: never the focused app or the screen.
    if (namesAnApp(query)) {
      const windows = await this.helper.call<DesktopWindowInfo[]>('list_windows', { includeMinimized: false });
      const found = resolveAppWindows(windows, query);
      if (!found) throw new AppWindowMissingError(query);
      windowId ??= found.windows[0].windowId;
      pid = found.pid;
      // One window only when that is what was asked; otherwise the whole app, menus and panels included.
      target = req.target === 'window' || !this.capturesWholeApps ? 'window' : 'app';
    }
    if (!target) {
      target = req.region ? 'region' : windowId ? 'window' : 'display';
    }

    const capture = (as: DesktopCaptureResult['targetType']) =>
      this.helper.call<HelperCapture>('capture', {
        target: as,
        displayId: req.displayId,
        windowId,
        pid,
        region: req.region,
        includeCursor: req.includeCursor ?? false,
        maxWidth: 1600,
        maxHeight: 1000,
      });
    let raw = await capture(target);
    if (target === 'app' && raw.capturedAs !== 'app') {
      // An older helper does not know app captures and may have taken the whole screen instead:
      // that picture is dropped here, never kept or returned, and the app's front window is used.
      target = 'window';
      raw = await capture(target);
    }

    const result: DesktopCaptureResult = {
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

    this.captures.record(result, owner);
    return result;
  }

  async accessibility(
    sessionName: string,
    req: DesktopAccessibilityRequest,
    signal?: AbortSignal
  ): Promise<AccessibilityTreeResult | DesktopActResult> {
    // Reading the tree is observation; an accessibility action is input and needs the lease.
    const grant = req.action === 'inspect_tree' ? undefined : this.acquireFor(sessionName);
    return this.enqueue(sessionName, async () => {
      this.assertRunnable(sessionName, signal, grant);
      if (req.action === 'inspect_tree') {
        this.assertMayObserve(sessionName);
        let pid = req.pid;
        // A process id with an app name is read only while that app still holds it.
        if (pid && req.appName && !(await this.resolveTargetApp({ pid, appName: req.appName }))) {
          throw new AppWindowMissingError(req);
        }
        if (!pid) {
          if (!namesAnApp(req)) throw new Error('Specify pid, windowId, or appName to inspect accessibility tree.');
          const target = await this.resolveTargetApp({ windowId: req.windowId, appName: req.appName, sessionName });
          if (!target) throw new AppWindowMissingError(req);
          pid = target.pid;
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
      if (grant) this.lease.assertCurrent(grant);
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

  /** Whether an action is meant for one app: it names one, or acts on a screenshot of one. */
  private aimsAtApp(req: DesktopActRequest, owner: string): boolean {
    if (namesAnApp(req)) return true;
    const type = req.screenshot_id ? this.captures.getCapture(req.screenshot_id, owner)?.targetType : undefined;
    return type === 'app' || type === 'window';
  }

  /**
   * Why a press at `points` would not reach `target`: another app's window on top, or no window
   * of the target there. Where the helper cannot list every window, the action goes ahead as
   * before; where it can but the list fails, the action is refused.
   */
  private async offAppRefusal(points: ScreenPointXY[], target: ResolvedTargetApp): Promise<string | null> {
    if (!this.capturesWholeApps) return null;
    // FlexCrew's own windows (the drawing overlay, the bar) let clicks through and are left out.
    const stack = await this.helper.call<StackedWindow[]>('window_stack', { excludePid: process.pid });
    const off = offAppPoint(stack, points, target.pid);
    return off ? offAppMessage(off, target.appName) : null;
  }

  async resolveTargetApp(req: {
    pid?: number;
    windowId?: string;
    appName?: string;
    screenshot_id?: string;
    sessionName?: string;
  }): Promise<ResolvedTargetApp | null> {
    if (req.screenshot_id && req.sessionName) {
      const cap = this.captures.getCapture(req.screenshot_id, req.sessionName);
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
    // A named app that is not on screen is null: never the focused app in its place.
    const match = resolveAppWindows(windows, { windowId: req.windowId, pid: req.pid, appName: req.appName });
    const front = match?.windows[0];
    return match && front ? { pid: match.pid, appName: match.appName, appId: match.appId, title: front.title } : null;
  }

  async act(
    sessionName: string,
    req: DesktopActRequest,
    signal?: AbortSignal
  ): Promise<DesktopActResult> {
    // Taken when the call arrives, so a busy desktop is reported at once and
    // queued work carries the generation it was queued under.
    const grant = this.acquireFor(sessionName);
    return this.enqueue(sessionName, async () => {
      this.assertRunnable(sessionName, signal, grant);

      if (req.action === 'wait') {
        await new Promise((r) => setTimeout(r, Math.min(10000, req.duration_ms ?? 1000)));
        this.assertRunnable(sessionName, signal, grant);
        const screenshot = await this.captureInternal(
          {
            action: 'capture',
            windowId: req.windowId,
            appName: req.appName,
          },
          sessionName
        );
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
        sessionName,
      });
      // An action aimed at an app that is not on screen is refused, never sent to whatever is in front.
      if (!target && !req.screenshot_id && namesAnApp(req)) throw new AppWindowMissingError(req);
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
        return await executeDesktopAct({
          helper: this.helper,
          captures: this.captures,
          owner: sessionName,
          req,
          target,
          appLabel,
          useBackground,
          capturePostAction: () =>
            this.captureInternal(
              {
                action: 'capture',
                windowId: req.windowId,
                appName: target?.appName ?? req.appName,
              },
              sessionName
            ),
          assertRunnable: () => this.assertRunnable(sessionName, signal, grant),
          onSecureFieldBlocked: () => this.pause(sessionName, 'secure_field'),
          pointGuard:
            target && !useBackground && this.aimsAtApp(req, sessionName)
              ? (points) => this.offAppRefusal(points, target)
              : undefined,
        });
      } finally {
        await this.helper.call('set_takeover_watch', { enabled: false }).catch(() => {});
        if (req.action === 'mouse_down' && (signal?.aborted || this.state.paused || !this.lease.isCurrent(grant))) {
          await this.helper.call('mouse_action', { type: 'up', x: 0, y: 0 }).catch(() => {});
        }
      }
    });
  }

  /**
   * Pause `sessionName`'s desktop control: every action it queued so far is
   * refused before its next OS event and its screenshots are forgotten, so
   * resuming needs a fresh look. Another chat's Stop changes nothing here.
   */
  async pause(sessionName: string, reason: DesktopControlState['pauseReason']): Promise<void> {
    this.lease.invalidate(sessionName, 'paused');
    this.captures.forget(sessionName);
    if (this.state.sessionName !== sessionName) return;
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
    if (this.state.sessionName !== sessionName) return;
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

  /**
   * End `sessionName`'s desktop control: its queued actions are refused, its
   * screenshots forgotten and the lease freed for others. The HUD and state
   * belong to the chat that was controlling, so another chat's stop leaves them.
   */
  async stop(sessionName: string): Promise<void> {
    this.lease.release(sessionName, 'stopped');
    this.captures.forget(sessionName);
    if (this.state.sessionName && this.state.sessionName !== sessionName) return;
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

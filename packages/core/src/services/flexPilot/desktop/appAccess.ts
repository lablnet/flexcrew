/**
 * Which app a Flex Pilot action lands in, and whether it may: the same
 * policy as the chat's desktop tools (`evaluateDesktopAppAccess`). Protected
 * and blocklisted apps are refused; an app that is not yet allowed needs the
 * user's approval, which lasts for this run only. Approving an app is a
 * separate decision from confirming a risky action: it never confirms one.
 */

import { evaluateDesktopAppAccess, type AppAccessDecision, type AppTargetDescriptor } from '../../desktopControl/appPolicy.js';
import type { DesktopControlBridge } from '../../../types/desktopControl.js';

export interface PilotTarget {
  appName?: string;
  pid?: number;
  windowId?: string;
}

export interface AppAccessDeps {
  bridge: Pick<DesktopControlBridge, 'resolveTargetApp'>;
  owner: string;
  /** The policy; the desktop tools' own one when absent. */
  evaluate?: (target: AppTargetDescriptor) => AppAccessDecision;
  /** Ask the user to let the run control `app`; absent: an app that needs approval is refused. */
  approve?: (app: AppTargetDescriptor, reason: string, signal: AbortSignal) => Promise<boolean>;
}

export class PilotAppAccess {
  private readonly approved = new Set<string>();
  private readonly evaluate: (target: AppTargetDescriptor) => AppAccessDecision;

  constructor(private readonly deps: AppAccessDeps) {
    this.evaluate = deps.evaluate ?? ((target) => evaluateDesktopAppAccess(target));
  }

  /** Null when an action on this screenshot or target may go ahead, otherwise why not. */
  async refusal(where: { screenshotId?: string; target?: PilotTarget }, signal: AbortSignal): Promise<string | null> {
    const { bridge, owner } = this.deps;
    const resolved = await bridge.resolveTargetApp({
      screenshot_id: where.screenshotId,
      sessionName: owner,
      appName: where.target?.appName,
      pid: where.target?.pid,
      windowId: where.target?.windowId,
    });
    const appName = resolved?.appName || where.target?.appName || 'Desktop';
    const app = { appName, appId: resolved?.appId || appName };
    const decision = this.evaluate(app);
    if (decision.status === 'blocked') return decision.reason;
    if (decision.status === 'allowed') return null;
    const key = app.appId.toLowerCase();
    if (this.approved.has(key)) return null;
    if (!this.deps.approve) return `${appName} is not allowed for desktop control yet; allow it in Settings first`;
    if (!(await this.deps.approve(app, decision.reason, signal))) return `you did not allow control of ${appName}`;
    this.approved.add(key);
    return null;
  }
}

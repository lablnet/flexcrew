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
    const app = await this.resolve(where);
    const decision = this.evaluate(app);
    if (decision.status === 'blocked') return decision.reason;
    if (decision.status === 'allowed') return null;
    const key = app.appId.toLowerCase();
    if (this.approved.has(key)) return null;
    if (!this.deps.approve) return `${app.appName} is not allowed for desktop control yet; allow it in Settings first`;
    if (!(await this.deps.approve(app, decision.reason, signal))) return `you did not allow control of ${app.appName}`;
    this.approved.add(key);
    return null;
  }

  /**
   * Whether the run may already act in this app, without asking: allowed by the policy or approved
   * earlier in this run. Used to decide whether to read the app's controls before any action.
   */
  async permits(where: { screenshotId?: string; target?: PilotTarget }): Promise<boolean> {
    const app = await this.resolve(where);
    const decision = this.evaluate(app);
    return decision.status === 'allowed' || (decision.status !== 'blocked' && this.approved.has(app.appId.toLowerCase()));
  }

  private async resolve(where: { screenshotId?: string; target?: PilotTarget }): Promise<{ appName: string; appId: string }> {
    const resolved = await this.deps.bridge.resolveTargetApp({
      screenshot_id: where.screenshotId,
      sessionName: this.deps.owner,
      appName: where.target?.appName,
      pid: where.target?.pid,
      windowId: where.target?.windowId,
    });
    const appName = resolved?.appName || where.target?.appName || 'Desktop';
    return { appName, appId: resolved?.appId || appName };
  }
}

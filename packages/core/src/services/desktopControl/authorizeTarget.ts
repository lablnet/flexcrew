import type { DesktopControlBridge } from '../../types/desktopControl.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { requestApproval } from '../agent/approval.js';
import { evaluateDesktopAppAccess } from './appPolicy.js';

export async function authorizeDesktopTarget(
  bridge: DesktopControlBridge,
  targetReq: { pid?: number; windowId?: string; appName?: string; screenshot_id?: string; sessionName?: string },
  actionDescription: string
): Promise<void> {
  const parent = getParentAgentContext();
  const allowAnyApp = parent?.agent.config.desktopControlAllowAnyApp === true;
  const resolved = await bridge.resolveTargetApp(targetReq);
  const appName = resolved?.appName || targetReq.appName || 'Desktop';
  const appId = resolved?.appId || appName;

  const decision = evaluateDesktopAppAccess({ appName, appId }, { allowAnyApp });
  if (decision.status === 'blocked') {
    throw new Error(`[BLOCKED] ${decision.reason}`);
  }
  if (decision.status === 'allowed') {
    return;
  }

  const details = [
    `App: ${appName}`,
    `App ID: ${appId}`,
    resolved?.title ? `Window: ${resolved.title}` : '',
    `Action: ${actionDescription}`,
  ]
    .filter(Boolean)
    .join('\n');

  const [approved, reason] = await requestApproval('desktop_control', details);
  if (!approved) {
    throw new Error(`[DENIED BY USER] Desktop control denied for ${appName}: ${reason}`);
  }
}

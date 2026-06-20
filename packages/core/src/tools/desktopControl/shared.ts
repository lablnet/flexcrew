import type { MessageContent } from '@langchain/core/messages';
import type { DesktopCaptureResult, DesktopControlBridge } from '../../types/desktopControl.js';
import { getParentAgentContext } from '../../agent/parentContext.js';
import { requestApproval } from '../../services/agent/approval.js';
import { evaluateDesktopAppAccess } from '../../services/desktopControl/appPolicy.js';
import {
  desktopControlUnavailable,
  getDesktopControlBridge,
  getDesktopControlContext,
} from '../../services/bridge/desktopControlBridge.js';

export function requireDesktopBridge(toolName: string): {
  bridge: DesktopControlBridge;
  sessionName: string;
  signal?: AbortSignal;
} {
  const bridge = getDesktopControlBridge();
  if (!bridge) {
    throw new Error(desktopControlUnavailable(toolName));
  }
  const ctx = getDesktopControlContext();
  const parent = getParentAgentContext();
  const sessionName = ctx?.sessionName ?? parent?.agent.sessionName ?? 'default';
  return { bridge, sessionName, signal: ctx?.signal };
}

export async function authorizeDesktopTarget(
  bridge: DesktopControlBridge,
  targetReq: { pid?: number; windowId?: string; appName?: string; screenshot_id?: string },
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

export function formatCaptureResult(
  capture: DesktopCaptureResult,
  prefixText?: string
): MessageContent {
  const winInfo = capture.window
    ? ` | app="${capture.window.appName}" (${capture.window.appId}) windowId=${capture.window.windowId} title="${capture.window.title}"`
    : '';
  const summary =
    `${prefixText ? `${prefixText}\n` : ''}` +
    `Desktop screenshot captured (${capture.imageWidth}x${capture.imageHeight}, scaleFactor=${capture.scaleFactor}, ` +
    `logicalBounds=${JSON.stringify(capture.logicalBounds)}). ` +
    `screenshot_id=${capture.screenshot_id}${winInfo}. ` +
    `Use x/y coordinates in the displayed image pixel space (0..${capture.imageWidth - 1}, 0..${capture.imageHeight - 1}).`;
  return [
    { type: 'text', text: summary },
    { type: 'image_url', image_url: { url: capture.dataUrl } },
  ];
}

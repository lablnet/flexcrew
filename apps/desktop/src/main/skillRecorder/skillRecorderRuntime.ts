import { randomUUID } from 'node:crypto';
import { join } from 'node:path';
import { getFlexCrewHome } from '@flexcrew/core/paths/flexcrewPaths.js';
import { evaluateDesktopAppAccess } from '@flexcrew/core/services/desktopControl/appPolicy.js';
import { SkillRecorder, type RecorderCapturePort } from '@flexcrew/core/services/skills/recording/skillRecorder.js';
import type { DesktopCaptureResult, DesktopWindowInfo } from '@flexcrew/core/types/desktopControl.js';
import { askOpenChatModel } from '../agentHost.js';
import { desktopControlService } from '../desktopControl/desktopControlService.js';
import { sendToPrimaryWindow } from '../windowRegistry.js';
import { RecordingIndicator } from './recordingIndicator.js';
import { SkillRecorderHost, type SkillRecorderHostDeps } from './skillRecorderHost.js';

/** Own queue name so a recording never shares ordering with a chat's Desktop Control. */
const RECORDER_SESSION = '__skill-recorder__';

/** The screen, read through the same native helper Desktop Control uses (observation only: no clicks, no typing). */
export const screenCapturePort: RecorderCapturePort = {
  async focusedWindow() {
    const windows = (await desktopControlService.observe(RECORDER_SESSION, { action: 'list_windows' })) as DesktopWindowInfo[];
    const focused = windows.find(w => w.isFocused);
    return focused ? { windowId: focused.windowId, appName: focused.appName, appId: focused.appId, title: focused.title } : null;
  },
  async captureWindow(windowId) {
    const shot = (await desktopControlService.observe(RECORDER_SESSION, {
      action: 'capture',
      target: 'window',
      windowId,
    })) as DesktopCaptureResult;
    return shot.dataUrl;
  },
};

export async function recorderReadiness(): ReturnType<SkillRecorderHostDeps['readiness']> {
  if (!(await desktopControlService.isAvailable())) {
    return { ok: false, reason: 'unavailable', message: 'Recording needs the screen helper, which is not built for this computer.' };
  }
  const permissions = await desktopControlService.getPermissions();
  if (permissions.screenRecording !== 'granted') {
    return { ok: false, reason: 'permission', message: 'Allow FlexCrew to record the screen in your system settings, then try again.' };
  }
  return { ok: true };
}

export const skillRecorder = new SkillRecorderHost({
  createRecorder: () =>
    new SkillRecorder({
      capture: screenCapturePort,
      timers: {
        now: () => Date.now(),
        every: (ms, run) => {
          const timer = setInterval(run, ms);
          return () => clearInterval(timer);
        },
      },
      // Only a refusal blocks: an app Desktop Control has not seen yet is fine to watch, not to control.
      isBlockedApp: target => evaluateDesktopAppAccess(target).status === 'blocked',
      newId: randomUUID,
    }),
  readiness: recorderReadiness,
  ask: content => askOpenChatModel(content),
  userSkillsDir: join(getFlexCrewHome(), 'skills'),
  indicator: new RecordingIndicator(),
  publish: view => sendToPrimaryWindow('skill-recorder:state', view),
  publishResult: result => sendToPrimaryWindow('skill-recorder:result', result),
});

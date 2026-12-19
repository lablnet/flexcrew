/**
 * Whether Flex Pilot can work on this computer, and what to do when it cannot: the desktop
 * helper, the two OS permissions it needs, and a model that can see. Pure and free of Node
 * imports; the host gathers the facts, the window shows the result. Nothing here is a secret.
 */

import { PILOT_NAME } from '../product.js';

type Permission = 'granted' | 'denied' | 'not_determined' | 'unsupported';

export interface PilotReadinessInput {
  platform: 'darwin' | 'win32' | 'linux';
  privateMode: boolean;
  /** The desktop helper program is built and present. */
  helper: boolean;
  /** The OS permissions, when the helper could report them. */
  permissions: { screenRecording: Permission; accessibility: Permission } | null;
  /** The model Flex Pilot would plan with, or null while Settings has none set up. */
  model: { name: string; vision: boolean } | null;
}

export interface ReadinessItem {
  id: 'private' | 'helper' | 'screen' | 'accessibility' | 'model';
  ok: boolean;
  label: string;
  /** What the user can do about it. */
  fix?: string;
}

export interface PilotReadiness {
  ready: boolean;
  items: ReadinessItem[];
  /** The model screenshots and tasks are sent to, when one that can see is set up. */
  recipient: string | null;
}

function permissionItem(id: 'screen' | 'accessibility', state: Permission | undefined, platform: PilotReadinessInput['platform']): ReadinessItem {
  const name = id === 'screen' ? 'Screen Recording' : 'Accessibility';
  const ok = state === 'granted' || state === 'unsupported';
  const where = platform === 'darwin' ? ` in System Settings › Privacy & Security › ${name}` : '';
  // macOS applies a new Screen Recording permission only to an app started after it was given.
  const then = id === 'screen' && platform === 'darwin' ? 'then quit and reopen FlexCrew' : 'then check again';
  return {
    id,
    ok,
    label: ok ? `${name} is allowed` : `${name} is not allowed yet`,
    ...(ok ? {} : { fix: `Allow FlexCrew${where}, ${then}.` }),
  };
}

export function pilotReadiness(input: PilotReadinessInput): PilotReadiness {
  const items: ReadinessItem[] = [];
  if (input.privateMode) {
    items.push({ id: 'private', ok: false, label: 'Private mode is on', fix: `${PILOT_NAME} sends screenshots to a model, so it is off in private mode.` });
  }
  items.push(
    input.helper
      ? { id: 'helper', ok: true, label: 'Desktop control is installed' }
      : { id: 'helper', ok: false, label: 'Desktop control is not installed', fix: 'This build has no desktop helper; install a FlexCrew release that includes it.' },
  );
  if (input.helper) {
    items.push(permissionItem('screen', input.permissions?.screenRecording, input.platform), permissionItem('accessibility', input.permissions?.accessibility, input.platform));
  }
  if (!input.model) items.push({ id: 'model', ok: false, label: 'No model yet', fix: 'Set up a model provider in Settings, or choose one in Settings › Flex Pilot.' });
  else if (!input.model.vision) items.push({ id: 'model', ok: false, label: `${input.model.name} cannot see the screen`, fix: 'Choose a model that can see images in Settings › Flex Pilot.' });
  else items.push({ id: 'model', ok: true, label: `Plans with ${input.model.name}` });
  return { ready: items.every((item) => item.ok), items, recipient: input.model?.vision ? input.model.name : null };
}

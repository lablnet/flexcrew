import type { AppLaunchPlan } from '../../types/appControl.js';

/** Wording of the approval requests. What is shown must be exactly what will run. */

/** The text shown in the approval dialog: the exact command, folder, added environment and port. */
export function describeLaunch(plan: AppLaunchPlan): string {
  const env = Object.entries(plan.env).map(([key, value]) => `  ${key}=${value}`);
  return [
    'Launch an app so the agent can test it (the agent can read and control its windows).',
    `Command: ${plan.command}`,
    `Folder: ${plan.cwd}`,
    env.length ? `Environment added:\n${env.join('\n')}` : 'Environment added: none',
    `Debugging port: 127.0.0.1:${plan.port} (this computer only)`,
    plan.profileDir
      ? 'Data: a throwaway profile, deleted when the app is closed'
      : "Data: the app's REAL profile and data",
    ...(plan.chromiumSandboxDisabled
      ? ["Note: the app's own Chromium sandbox is off for this run (--no-sandbox), because it runs inside FlexCrew's protected shell."]
      : []),
  ].join('\n');
}

/** Approval text for attaching to an app the user already started with a debugging port. */
export function describeAttach(port: number): string {
  return [
    'Attach to an app that is already running so the agent can test it (the agent can read and control its windows).',
    `Debugging port: 127.0.0.1:${port} (this computer only)`,
    'The agent cannot run scripts in this app, and closing the session leaves the app running.',
  ].join('\n');
}

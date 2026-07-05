import * as path from 'node:path';
import type { AppLaunchPlan, AppLaunchRequest } from '../../types/appControl.js';
import { shellQuote } from '../../utils/shellQuote.js';
import { AppControlError } from './errors.js';

/**
 * Pure rules for turning a launch request into the exact command, environment and debugging port
 * that will run. The result is what the user approves (see `approvalText.ts`), so nothing may be
 * added after this point.
 */

/** Placeholder the agent may put where the debugging port belongs (e.g. after a script's `--`). */
export const PORT_TOKEN = '{port}';
/** Placeholder for the throwaway profile directory. */
export const PROFILE_TOKEN = '{user_data_dir}';

const NO_SANDBOX_FLAG = '--no-sandbox';

const ENV_KEY = /^[A-Za-z_][A-Za-z0-9_]*$/;
const MAX_ENV_VARS = 32;
const MAX_ENV_VALUE_CHARS = 4096;
const MAX_COMMAND_CHARS = 8192;
const MAX_ARGS = 64;

/** The launch request itself is not acceptable (bad flags, environment or arguments). */
export class AppLaunchError extends AppControlError {}

function quoteArgument(value: string, platform: NodeJS.Platform): string {
  if (platform === 'win32') return `"${value.replace(/"/g, '\\"')}"`;
  return shellQuote(value);
}

/** Directory inside the throwaway profile that the app uses as its Chromium user data dir. */
export function profileUserDataDir(profileDir: string): string {
  return path.join(profileDir, 'user-data');
}

/** Directory inside the throwaway profile used as `FLEXCREW_HOME`, so FlexCrew builds never touch real data. */
export function profileFlexcrewHome(profileDir: string): string {
  return path.join(profileDir, 'flexcrew-home');
}

/**
 * The debugging port must be chosen by FlexCrew and stay on loopback: a fixed port could collide
 * with (and attach to) another app, and a non-loopback address would expose full control of the
 * app to the network.
 */
function assertDebugFlagsAreOurs(text: string, isolated: boolean): void {
  if (/--remote-debugging-(address|pipe)/i.test(text)) {
    throw new AppLaunchError(
      'Do not pass --remote-debugging-address or --remote-debugging-pipe: the debugging port is opened on 127.0.0.1 only.'
    );
  }
  if (/--remote-debugging-port(?!=\{port\})/i.test(text)) {
    throw new AppLaunchError(
      `Do not choose the debugging port yourself. Write --remote-debugging-port=${PORT_TOKEN} (or leave the flag out) and a free port is filled in.`
    );
  }
  if (isolated && /--user-data-dir(?!=\{user_data_dir\})/i.test(text)) {
    throw new AppLaunchError(
      `Launches use a throwaway profile. Write --user-data-dir=${PROFILE_TOKEN} (or leave the flag out), or set isolated=false if the user asked to use the app's real profile.`
    );
  }
  if (!isolated && text.includes(PROFILE_TOKEN)) {
    throw new AppLaunchError(`${PROFILE_TOKEN} is only available when isolated is true.`);
  }
}

function validatedEnvironment(env: AppLaunchRequest['env'], isolated: boolean): Record<string, string> {
  const entries = Object.entries(env ?? {});
  if (entries.length > MAX_ENV_VARS) throw new AppLaunchError(`At most ${MAX_ENV_VARS} environment variables may be set.`);
  const result: Record<string, string> = {};
  for (const [key, value] of entries) {
    if (!ENV_KEY.test(key)) throw new AppLaunchError(`Invalid environment variable name: ${key}`);
    if (typeof value !== 'string' || value.length > MAX_ENV_VALUE_CHARS || value.includes('\0')) {
      throw new AppLaunchError(`Invalid value for environment variable ${key}.`);
    }
    if (isolated && key === 'FLEXCREW_HOME') {
      throw new AppLaunchError('FLEXCREW_HOME is set to a throwaway folder. Set isolated=false if the user asked to use real data.');
    }
    result[key] = value;
  }
  return result;
}

/**
 * Resolve a request into the command line that will run.
 *
 * Preconditions: exactly one of `command` / `executable`; `port` is a free loopback port;
 * `profileDir` is given exactly when the request is isolated.
 * Postcondition: the command contains one `--remote-debugging-port=<port>` and, when isolated,
 * one `--user-data-dir` inside `profileDir`.
 */
export function buildLaunchPlan(
  request: AppLaunchRequest,
  resolved: { port: number; profileDir?: string; platform?: NodeJS.Platform; disableChromiumSandbox?: boolean }
): AppLaunchPlan {
  const platform = resolved.platform ?? process.platform;
  const command = request.command?.trim();
  const executable = request.executable?.trim();
  if (Boolean(command) === Boolean(executable)) {
    throw new AppLaunchError('Give either "command" (a shell command) or "executable" (with optional "args"), not both.');
  }
  if (command && request.args?.length) throw new AppLaunchError('"args" is only used with "executable".');
  if (request.isolated !== Boolean(resolved.profileDir)) {
    throw new AppLaunchError('A throwaway profile directory is required exactly when the launch is isolated.');
  }
  if ((request.args?.length ?? 0) > MAX_ARGS) throw new AppLaunchError(`At most ${MAX_ARGS} arguments are supported.`);

  const raw = command ?? [executable!, ...(request.args ?? [])].join(' ');
  if (raw.length > MAX_COMMAND_CHARS || raw.includes('\0')) throw new AppLaunchError('The launch command is too long or malformed.');
  assertDebugFlagsAreOurs(raw, request.isolated);

  const userDataDir = resolved.profileDir ? profileUserDataDir(resolved.profileDir) : undefined;
  const fill = (text: string, quoteProfile: boolean): string =>
    text
      .split(PORT_TOKEN).join(String(resolved.port))
      .split(PROFILE_TOKEN).join(userDataDir ? (quoteProfile ? quoteArgument(userDataDir, platform) : userDataDir) : '');

  // A shell command is filled in place (the profile path is quoted for the shell); executable
  // arguments are filled first and then quoted whole, so they are never expanded by the shell.
  let line = command
    ? fill(command, true)
    : [executable!, ...(request.args ?? [])].map((part) => quoteArgument(fill(part, false), platform)).join(' ');

  // The flags are appended unless the request already placed them; a placeholder used for
  // something else (e.g. `--port={port}`) must not leave the app without its debugging port.
  if (!raw.includes(`--remote-debugging-port=${PORT_TOKEN}`)) line += ` --remote-debugging-port=${resolved.port}`;
  if (userDataDir && !raw.includes(`--user-data-dir=${PROFILE_TOKEN}`)) {
    line += ` --user-data-dir=${quoteArgument(userDataDir, platform)}`;
  }

  const env = validatedEnvironment(request.env, request.isolated);
  if (resolved.profileDir) env.FLEXCREW_HOME = profileFlexcrewHome(resolved.profileDir);

  // Inside the protected shell Chromium cannot start its own sandbox and would crash on launch.
  // The flag covers Chromium/Chrome; the variable reaches Electron through any dev script.
  const chromiumSandboxDisabled = resolved.disableChromiumSandbox === true;
  if (chromiumSandboxDisabled) {
    if (!/(^|\s)--no-sandbox(\s|$)/.test(line)) line += ` ${NO_SANDBOX_FLAG}`;
    env.ELECTRON_DISABLE_SANDBOX = '1';
  }

  return { command: line, cwd: request.cwd, env, port: resolved.port, profileDir: resolved.profileDir, chromiumSandboxDisabled };
}

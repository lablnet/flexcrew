import { pickEnvironment } from '../../utils/environment.js';

/**
 * Environment for launched apps. Like `hypervisorEnvironment`, the child never inherits
 * `process.env`: only variables a GUI app or dev script genuinely needs are copied, so API keys and
 * tokens of the FlexCrew process stay out of the app under test.
 */
const APP_ENV_ALLOWLIST = [
  // Locating programs and the user's home.
  'PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'TMPDIR',
  // Locale and terminal.
  'LANG', 'LC_ALL', 'LC_CTYPE', 'TERM',
  // Linux display and session.
  'DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'XDG_RUNTIME_DIR', 'XDG_SESSION_TYPE', 'XDG_CURRENT_DESKTOP', 'DBUS_SESSION_BUS_ADDRESS',
  // Windows.
  'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES', 'SYSTEMROOT', 'SystemRoot', 'SYSTEMDRIVE', 'WINDIR', 'TEMP', 'TMP', 'ComSpec', 'PATHEXT',
] as const;

/** Build the allowlisted base environment for a launched app. */
export function appBaseEnvironment(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return pickEnvironment(source, APP_ENV_ALLOWLIST);
}

/** Base environment plus the variables the user approved for this launch (approved values win). */
export function appLaunchEnvironment(base: NodeJS.ProcessEnv, approved: Readonly<Record<string, string>>): NodeJS.ProcessEnv {
  return { ...base, ...approved };
}

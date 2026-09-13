import { pickEnvironment } from '../../utils/environment.js';

/**
 * Environment for the user's terminal. Like every other child FlexCrew starts, the shell never
 * inherits `process.env`: provider keys and tokens of the FlexCrew process stay out of it. The
 * shell is started as a login shell, so the user's own profile still sets up their tools.
 */
const TERMINAL_ENV_ALLOWLIST = [
  // Locating programs and the user's home.
  'PATH', 'HOME', 'USER', 'LOGNAME', 'SHELL', 'TMPDIR',
  // Locale, terminal and editor.
  'LANG', 'LC_ALL', 'LC_CTYPE', 'TERM', 'COLORTERM', 'TZ', 'EDITOR', 'VISUAL', 'PAGER',
  // The user's own SSH agent, so `git push` works as it does in their terminal.
  'SSH_AUTH_SOCK',
  // Linux session.
  'DISPLAY', 'WAYLAND_DISPLAY', 'XAUTHORITY', 'XDG_RUNTIME_DIR', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'XDG_CACHE_HOME', 'DBUS_SESSION_BUS_ADDRESS',
  // Windows.
  'USERPROFILE', 'APPDATA', 'LOCALAPPDATA', 'PROGRAMDATA', 'PROGRAMFILES', 'SYSTEMROOT', 'SystemRoot', 'SYSTEMDRIVE', 'WINDIR', 'TEMP', 'TMP', 'ComSpec', 'PATHEXT', 'HOMEDRIVE', 'HOMEPATH',
] as const;

export function terminalEnvironment(source: NodeJS.ProcessEnv = process.env): NodeJS.ProcessEnv {
  return pickEnvironment(source, TERMINAL_ENV_ALLOWLIST);
}

import { execFileSync } from 'node:child_process';
import { shellQuote } from '@flexcrew/core/utils/shellQuote.js';
import { chmodSync, existsSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getFlexCrewHome } from '@flexcrew/core/paths/flexcrewPaths.js';
import { CHROME_NATIVE_HOST_NAME } from '@flexcrew/core/services/browser/chromeBridgeProtocol.js';
import {
  CHROME_BRIDGE_EXTENSION_ID,
  type ChromeNativeHostInstallResult,
} from '@flexcrew/core/types/browserProfiles.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Where one Chromium browser looks for native messaging hosts.
 * - macOS/Linux: a manifest file inside `dir`.
 * - Windows: a `HKCU` registry key (`registryKey`) whose default value is the
 *   manifest's path; Chrome does not scan directories on Windows.
 */
interface NativeHostTarget {
  label: string;
  /** Exists only when the browser is installed for this user. */
  browserParentDir: string;
  /** Directory holding the manifest file. */
  dir: string;
  registryKey?: string;
}

/**
 * Resolve the bundled Chrome extension folder.
 * - Packaged app: `<resources>/chrome-extension` (copied by electron-builder `extraResources`).
 * - Dev/built from source: the nearest `native/chrome-extension` above `startDir`. The
 *   main bundle's own location differs between `electron-vite dev`, `build` and tests,
 *   so we search upward rather than assume a fixed depth.
 * Throws when it cannot be found, rather than returning a path that does not exist.
 */
export function resolveChromeExtensionDir(
  startDir: string = __dirname,
  resourcesPath: string | undefined = process.resourcesPath
): string {
  const hasManifest = (dir: string) => existsSync(path.join(dir, 'manifest.json'));
  if (resourcesPath) {
    const packaged = path.join(resourcesPath, 'chrome-extension');
    if (hasManifest(packaged)) return packaged;
  }
  for (let dir = path.resolve(startDir); ; dir = path.dirname(dir)) {
    const candidate = path.join(dir, 'native', 'chrome-extension');
    if (hasManifest(candidate)) return candidate;
    if (path.dirname(dir) === dir) break;
  }
  throw new Error(
    'The FlexCrew Chrome extension folder (native/chrome-extension) was not found next to this app.'
  );
}

/** Like resolveChromeExtensionDir, but for status display: undefined instead of throwing. */
export function findChromeExtensionDir(): string | undefined {
  try {
    return resolveChromeExtensionDir();
  } catch {
    return undefined;
  }
}

function getNativeHostTargets(): NativeHostTarget[] {
  const home = os.homedir();
  if (process.platform === 'darwin') {
    const appSupport = path.join(home, 'Library', 'Application Support');
    return [
      { label: 'Google Chrome', browserParentDir: path.join(appSupport, 'Google', 'Chrome'), dir: path.join(appSupport, 'Google', 'Chrome', 'NativeMessagingHosts') },
      { label: 'Arc', browserParentDir: path.join(appSupport, 'Arc', 'User Data'), dir: path.join(appSupport, 'Arc', 'User Data', 'NativeMessagingHosts') },
      { label: 'Brave', browserParentDir: path.join(appSupport, 'BraveSoftware', 'Brave-Browser'), dir: path.join(appSupport, 'BraveSoftware', 'Brave-Browser', 'NativeMessagingHosts') },
      { label: 'Microsoft Edge', browserParentDir: path.join(appSupport, 'Microsoft Edge'), dir: path.join(appSupport, 'Microsoft Edge', 'NativeMessagingHosts') },
      { label: 'Vivaldi', browserParentDir: path.join(appSupport, 'Vivaldi'), dir: path.join(appSupport, 'Vivaldi', 'NativeMessagingHosts') },
      { label: 'Chromium', browserParentDir: path.join(appSupport, 'Chromium'), dir: path.join(appSupport, 'Chromium', 'NativeMessagingHosts') },
    ];
  }

  if (process.platform === 'linux') {
    const config = path.join(home, '.config');
    return [
      { label: 'Google Chrome', browserParentDir: path.join(config, 'google-chrome'), dir: path.join(config, 'google-chrome', 'NativeMessagingHosts') },
      { label: 'Brave', browserParentDir: path.join(config, 'BraveSoftware', 'Brave-Browser'), dir: path.join(config, 'BraveSoftware', 'Brave-Browser', 'NativeMessagingHosts') },
      { label: 'Microsoft Edge', browserParentDir: path.join(config, 'microsoft-edge'), dir: path.join(config, 'microsoft-edge', 'NativeMessagingHosts') },
      { label: 'Vivaldi', browserParentDir: path.join(config, 'vivaldi'), dir: path.join(config, 'vivaldi', 'NativeMessagingHosts') },
      { label: 'Chromium', browserParentDir: path.join(config, 'chromium'), dir: path.join(config, 'chromium', 'NativeMessagingHosts') },
    ];
  }

  // Windows: one shared manifest file, registered per browser in the current user's registry.
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');
  const manifestDir = path.join(getFlexCrewHome(), 'browser', 'native-messaging');
  const key = (vendorPath: string) =>
    `HKCU\\Software\\${vendorPath}\\NativeMessagingHosts\\${CHROME_NATIVE_HOST_NAME}`;
  return [
    // Vivaldi reads Chrome's key, so registering Chrome covers it too.
    { label: 'Google Chrome', browserParentDir: path.join(localAppData, 'Google', 'Chrome'), dir: manifestDir, registryKey: key('Google\\Chrome') },
    { label: 'Microsoft Edge', browserParentDir: path.join(localAppData, 'Microsoft', 'Edge'), dir: manifestDir, registryKey: key('Microsoft\\Edge') },
    { label: 'Brave', browserParentDir: path.join(localAppData, 'BraveSoftware', 'Brave-Browser'), dir: manifestDir, registryKey: key('BraveSoftware\\Brave-Browser') },
    { label: 'Chromium', browserParentDir: path.join(localAppData, 'Chromium'), dir: manifestDir, registryKey: key('Chromium') },
  ];
}

/** Run `reg.exe`; returns false when the command fails (e.g. key missing). */
function runReg(args: string[]): boolean {
  try {
    execFileSync('reg', args, { stdio: 'ignore', windowsHide: true, timeout: 10_000 });
    return true;
  } catch {
    return false;
  }
}

/**
 * Browsers with a registered host, cached on Windows because checking spawns
 * `reg.exe` and status is read on every tab update. Reset by install/uninstall.
 */
let registeredBrowsersCache: string[] | null = null;

function isRegistered(target: NativeHostTarget): boolean {
  const manifestPath = path.join(target.dir, `${CHROME_NATIVE_HOST_NAME}.json`);
  if (!existsSync(manifestPath)) return false;
  return target.registryKey ? runReg(['query', target.registryKey, '/ve']) : true;
}

/** Check which installed Chromium browsers currently have the FlexCrew Native Messaging host registered. */
export function inspectInstalledNativeHosts(): { installed: boolean; browsers: string[] } {
  const lookup = () =>
    getNativeHostTargets()
      .filter(isRegistered)
      .map((t) => t.label);
  // File checks are cheap, so only Windows (registry) results are cached.
  if (process.platform !== 'win32') {
    const browsers = lookup();
    return { installed: browsers.length > 0, browsers };
  }
  registeredBrowsersCache ??= lookup();
  const browsers = [...registeredBrowsersCache];
  return { installed: browsers.length > 0, browsers };
}

/** Validate a Chrome extension ID (32 lowercase letters a-p). */
export function normalizeExtensionId(raw: string): string {
  const cleaned = raw.trim().toLowerCase();
  if (!/^[a-p]{32}$/.test(cleaned)) {
    throw new Error('Invalid Chrome Extension ID. Copy the 32-character ID shown on chrome://extensions.');
  }
  return cleaned;
}

/** Environment variable with extra extension IDs (comma-separated) allowed to start the host. */
export const DEV_EXTENSION_IDS_ENV = 'FLEXCREW_CHROME_EXTENSION_IDS';

/**
 * Extension IDs allowed to start the native host: always the Chrome Web Store ID,
 * plus any developer IDs from `FLEXCREW_CHROME_EXTENSION_IDS`. An unpacked copy gets
 * an ID derived from its folder path, so developers testing one list it there.
 * An invalid developer ID fails the install instead of being silently skipped.
 */
export function allowedExtensionIds(env: NodeJS.ProcessEnv = process.env): string[] {
  const extra = (env[DEV_EXTENSION_IDS_ENV] ?? '')
    .split(',')
    .map((id) => id.trim())
    .filter(Boolean)
    .map(normalizeExtensionId);
  return [...new Set([CHROME_BRIDGE_EXTENSION_ID, ...extra])];
}

/** Quote a value for POSIX `sh`: wrap in single quotes; an embedded `'` becomes `'\''`. */
export function quotePosixShellArg(value: string): string {
  return shellQuote(value);
}

/**
 * Characters `cmd.exe` interprets even inside double quotes (`%` and `!` expansion,
 * `^` escaping, the closing quote itself) plus redirection/pipes and line breaks.
 * cmd has no reliable way to escape them, so such paths are refused instead.
 */
const UNSAFE_CMD_PATH = /["%^&|<>!\r\n]/;

/** Double-quote a path for a `.cmd` script; throws when it holds characters cmd would interpret. */
export function quoteWindowsCmdPath(value: string): string {
  if (UNSAFE_CMD_PATH.test(value)) {
    throw new Error(
      `Cannot install the Chrome native host: the path "${value}" contains characters (" % ^ & | < > ! or a line break) that are unsafe in a Windows launcher script. Move FlexCrew to a folder without them.`
    );
  }
  return `"${value}"`;
}

/** Launcher file name per platform, placed in `<FLEXCREW_HOME>/browser/`. */
export function nativeHostLauncherName(platform: NodeJS.Platform = process.platform): string {
  return platform === 'win32' ? 'flexcrew-chrome-host.cmd' : 'flexcrew-chrome-host.sh';
}

/**
 * Build the text of the launcher Chrome executes for the native host. Pure, so the
 * quoting can be tested for any platform. Paths come from the install location and
 * may contain spaces, quotes or shell metacharacters; they are always quoted (POSIX)
 * or validated and quoted (Windows) so they can never run as commands.
 */
export function buildNativeHostLauncher(
  platform: NodeJS.Platform,
  nodeExec: string,
  hostMjsPath: string
): string {
  if (platform === 'win32') {
    return `@echo off\r\nset ELECTRON_RUN_AS_NODE=1\r\n${quoteWindowsCmdPath(nodeExec)} ${quoteWindowsCmdPath(hostMjsPath)} %*\r\n`;
  }
  return `#!/bin/sh\nexport ELECTRON_RUN_AS_NODE=1\nexec ${quotePosixShellArg(nodeExec)} ${quotePosixShellArg(hostMjsPath)} "$@"\n`;
}

/**
 * Create the local native messaging launcher script and register the manifest
 * for all detected Chromium browsers on this machine.
 */
export function installChromeNativeHost(): ChromeNativeHostInstallResult {
  const extensionIds = allowedExtensionIds();
  const extensionDir = resolveChromeExtensionDir();
  const hostMjsPath = path.join(extensionDir, 'native-host.mjs');
  if (!existsSync(hostMjsPath)) {
    throw new Error(`Chrome native host script not found at ${hostMjsPath}`);
  }

  const binDir = path.join(getFlexCrewHome(), 'browser');
  mkdirSync(binDir, { recursive: true, mode: 0o700 });

  const hostScriptPath = path.join(binDir, nativeHostLauncherName());
  // Built (and validated) before anything is written, so a refused path leaves no partial install.
  const launcher = buildNativeHostLauncher(process.platform, process.execPath, hostMjsPath);
  // Owner-only: Chrome runs the launcher as this user, nobody else needs to read or run it.
  writeFileSync(hostScriptPath, launcher, { encoding: 'utf8', mode: 0o700 });
  chmodSync(hostScriptPath, 0o700);

  const manifest = {
    name: CHROME_NATIVE_HOST_NAME,
    description: 'FlexCrew Desktop & CLI Browser Bridge Native Messaging Host',
    path: hostScriptPath,
    type: 'stdio',
    allowed_origins: extensionIds.map((id) => `chrome-extension://${id}/`),
  };

  const installed: string[] = [];
  const skipped: string[] = [];
  const manifestPaths = new Set<string>();

  for (const target of getNativeHostTargets()) {
    if (!existsSync(target.browserParentDir)) {
      skipped.push(target.label);
      continue;
    }
    mkdirSync(target.dir, { recursive: true });
    const manifestPath = path.join(target.dir, `${CHROME_NATIVE_HOST_NAME}.json`);
    writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
    manifestPaths.add(manifestPath);
    if (
      target.registryKey &&
      !runReg(['add', target.registryKey, '/ve', '/t', 'REG_SZ', '/d', manifestPath, '/f'])
    ) {
      skipped.push(target.label);
      continue;
    }
    installed.push(target.label);
  }
  registeredBrowsersCache = null;

  return {
    installed,
    skipped,
    manifestPaths: [...manifestPaths],
    hostScriptPath,
    extensionDir,
    extensionIds,
  };
}

/** Remove all installed FlexCrew Native Messaging manifests and Windows registry keys. */
export function uninstallChromeNativeHost(): { removed: string[] } {
  const removed: string[] = [];
  for (const target of getNativeHostTargets()) {
    const manifestPath = path.join(target.dir, `${CHROME_NATIVE_HOST_NAME}.json`);
    const hadKey = target.registryKey ? runReg(['delete', target.registryKey, '/f']) : false;
    const hadFile = existsSync(manifestPath);
    // On Windows the manifest is shared, so it is removed once all keys are gone (below).
    if (hadFile && !target.registryKey) rmSync(manifestPath, { force: true });
    if (hadKey || (hadFile && !target.registryKey)) removed.push(target.label);
  }
  if (process.platform === 'win32') {
    const shared = getNativeHostTargets()[0];
    if (shared) rmSync(path.join(shared.dir, `${CHROME_NATIVE_HOST_NAME}.json`), { force: true });
  }
  rmSync(path.join(getFlexCrewHome(), 'browser', nativeHostLauncherName()), { force: true });
  registeredBrowsersCache = null;
  return { removed };
}

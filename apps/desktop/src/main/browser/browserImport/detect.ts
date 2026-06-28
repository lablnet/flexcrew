import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { BrowserVendor, DetectedBrowserProfile } from '@flexcrew/core/types/browserProfiles.js';

/** Where one Chromium-family browser keeps its profiles and (macOS) its cookie key. */
export interface ChromiumVendorSpec {
  vendor: BrowserVendor;
  label: string;
  /** macOS Keychain item holding the cookie encryption password; empty elsewhere. */
  keychainService: string;
  keychainAccount: string;
  userDataDir: () => string | null;
}

/** Chromium-family browsers FlexCrew can import from on the current OS. */
export function getChromiumVendorSpecs(): ChromiumVendorSpec[] {
  const home = os.homedir();
  const localAppData = process.env.LOCALAPPDATA || path.join(home, 'AppData', 'Local');

  if (process.platform === 'darwin') {
    const appSupport = path.join(home, 'Library', 'Application Support');
    return [
      { vendor: 'chrome', label: 'Google Chrome', keychainService: 'Chrome Safe Storage', keychainAccount: 'Chrome', userDataDir: () => path.join(appSupport, 'Google', 'Chrome') },
      { vendor: 'arc', label: 'Arc', keychainService: 'Arc Safe Storage', keychainAccount: 'Arc', userDataDir: () => path.join(appSupport, 'Arc', 'User Data') },
      { vendor: 'brave', label: 'Brave', keychainService: 'Brave Safe Storage', keychainAccount: 'Brave', userDataDir: () => path.join(appSupport, 'BraveSoftware', 'Brave-Browser') },
      { vendor: 'edge', label: 'Microsoft Edge', keychainService: 'Microsoft Edge Safe Storage', keychainAccount: 'Microsoft Edge', userDataDir: () => path.join(appSupport, 'Microsoft Edge') },
      { vendor: 'vivaldi', label: 'Vivaldi', keychainService: 'Vivaldi Safe Storage', keychainAccount: 'Vivaldi', userDataDir: () => path.join(appSupport, 'Vivaldi') },
      { vendor: 'chromium', label: 'Chromium', keychainService: 'Chromium Safe Storage', keychainAccount: 'Chromium', userDataDir: () => path.join(appSupport, 'Chromium') },
    ];
  }

  if (process.platform === 'win32') {
    return [
      { vendor: 'chrome', label: 'Google Chrome', keychainService: '', keychainAccount: '', userDataDir: () => path.join(localAppData, 'Google', 'Chrome', 'User Data') },
      { vendor: 'edge', label: 'Microsoft Edge', keychainService: '', keychainAccount: '', userDataDir: () => path.join(localAppData, 'Microsoft', 'Edge', 'User Data') },
      { vendor: 'brave', label: 'Brave', keychainService: '', keychainAccount: '', userDataDir: () => path.join(localAppData, 'BraveSoftware', 'Brave-Browser', 'User Data') },
      { vendor: 'vivaldi', label: 'Vivaldi', keychainService: '', keychainAccount: '', userDataDir: () => path.join(localAppData, 'Vivaldi', 'User Data') },
      { vendor: 'chromium', label: 'Chromium', keychainService: '', keychainAccount: '', userDataDir: () => path.join(localAppData, 'Chromium', 'User Data') },
    ];
  }

  const config = path.join(home, '.config');
  return [
    { vendor: 'chrome', label: 'Google Chrome', keychainService: '', keychainAccount: '', userDataDir: () => path.join(config, 'google-chrome') },
    { vendor: 'brave', label: 'Brave', keychainService: '', keychainAccount: '', userDataDir: () => path.join(config, 'BraveSoftware', 'Brave-Browser') },
    { vendor: 'edge', label: 'Microsoft Edge', keychainService: '', keychainAccount: '', userDataDir: () => path.join(config, 'microsoft-edge') },
    { vendor: 'vivaldi', label: 'Vivaldi', keychainService: '', keychainAccount: '', userDataDir: () => path.join(config, 'vivaldi') },
    { vendor: 'chromium', label: 'Chromium', keychainService: '', keychainAccount: '', userDataDir: () => path.join(config, 'chromium') },
  ];
}

function getFirefoxProfilesDir(): string | null {
  const home = os.homedir();
  if (process.platform === 'darwin') {
    return path.join(home, 'Library', 'Application Support', 'Firefox', 'Profiles');
  }
  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(home, 'AppData', 'Roaming');
    return path.join(appData, 'Mozilla', 'Firefox', 'Profiles');
  }
  return path.join(home, '.mozilla', 'firefox');
}

function readChromiumProfileDisplayName(profileDir: string, fallback: string): string {
  try {
    const prefsPath = path.join(profileDir, 'Preferences');
    if (!existsSync(prefsPath)) return fallback;
    const prefs = JSON.parse(readFileSync(prefsPath, 'utf8')) as {
      profile?: { name?: string };
    };
    return prefs.profile?.name?.trim() || fallback;
  } catch {
    return fallback;
  }
}

/** Chromium moved the cookie DB into `Network/`; older profiles keep it at the root. */
export function findChromiumCookieDb(profileDir: string): string | null {
  const modern = path.join(profileDir, 'Network', 'Cookies');
  if (existsSync(modern)) return modern;
  const legacy = path.join(profileDir, 'Cookies');
  if (existsSync(legacy)) return legacy;
  return null;
}

function isDirectory(dir: string): boolean {
  try {
    return statSync(dir).isDirectory();
  } catch {
    return false;
  }
}

function detectChromiumProfiles(): DetectedBrowserProfile[] {
  const detected: DetectedBrowserProfile[] = [];
  const isWin = process.platform === 'win32';
  const isMac = process.platform === 'darwin';

  for (const spec of getChromiumVendorSpecs()) {
    const root = spec.userDataDir();
    if (!root || !existsSync(root)) continue;
    let entries: string[];
    try {
      entries = readdirSync(root);
    } catch {
      continue;
    }

    for (const entry of entries) {
      if (entry !== 'Default' && !entry.startsWith('Profile ')) continue;
      const profileDir = path.join(root, entry);
      if (!isDirectory(profileDir)) continue;
      const hasBookmarks = existsSync(path.join(profileDir, 'Bookmarks'));
      const hasHistory = existsSync(path.join(profileDir, 'History'));
      const hasCookies = Boolean(findChromiumCookieDb(profileDir));
      if (!hasBookmarks && !hasHistory && !hasCookies) continue;

      detected.push({
        vendor: spec.vendor,
        vendorLabel: spec.label,
        profileId: entry,
        profileName: readChromiumProfileDisplayName(profileDir, entry),
        profileDir,
        capabilities: {
          bookmarks: hasBookmarks,
          history: hasHistory,
          cookies: hasCookies && isMac,
          cookieNote: !hasCookies
            ? undefined
            : isMac
              ? 'macOS will ask for Keychain access to decrypt cookies.'
              : isWin
                ? 'Windows Chrome/Edge App-Bound Encryption (v20) blocks direct cookie reads. Use Connected Chrome Extension or import a cookie file.'
                : 'Linux encrypted cookies require keyring access; use Connected Chrome Extension or import a cookie file.',
        },
      });
    }
  }
  return detected;
}

function detectFirefoxProfiles(): DetectedBrowserProfile[] {
  const ffDir = getFirefoxProfilesDir();
  if (!ffDir || !existsSync(ffDir)) return [];
  const detected: DetectedBrowserProfile[] = [];
  let entries: string[];
  try {
    entries = readdirSync(ffDir);
  } catch {
    return [];
  }
  for (const entry of entries) {
    const profileDir = path.join(ffDir, entry);
    if (!isDirectory(profileDir)) continue;
    const hasPlaces = existsSync(path.join(profileDir, 'places.sqlite'));
    const hasCookies = existsSync(path.join(profileDir, 'cookies.sqlite'));
    if (!hasPlaces && !hasCookies) continue;

    detected.push({
      vendor: 'firefox',
      vendorLabel: 'Mozilla Firefox',
      profileId: entry,
      profileName: entry.replace(/^[a-z0-9]+\./i, '') || entry,
      profileDir,
      capabilities: {
        bookmarks: hasPlaces,
        history: hasPlaces,
        cookies: hasCookies,
        cookieNote: hasCookies ? 'Firefox cookies can be imported directly.' : undefined,
      },
    });
  }
  return detected;
}

function detectSafari(): DetectedBrowserProfile[] {
  if (process.platform !== 'darwin') return [];
  const safariDir = path.join(os.homedir(), 'Library', 'Safari');
  if (!existsSync(safariDir)) return [];
  return [
    {
      vendor: 'safari',
      vendorLabel: 'Safari',
      profileId: 'default',
      profileName: 'Safari',
      profileDir: safariDir,
      capabilities: {
        bookmarks: false,
        history: existsSync(path.join(safariDir, 'History.db')),
        cookies: false,
        cookieNote:
          'Safari protects Bookmarks/Cookies with macOS Full Disk Access. Export bookmarks as HTML from Safari → File → Export → Bookmarks and import via File Import.',
      },
    },
  ];
}

/** Detect installed host browsers and their profiles along with OS-accurate import capabilities. */
export function detectInstalledBrowsers(): DetectedBrowserProfile[] {
  return [...detectChromiumProfiles(), ...detectFirefoxProfiles(), ...detectSafari()];
}

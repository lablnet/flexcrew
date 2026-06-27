import { desktopCapturer, session, systemPreferences } from 'electron';
import type {
  MediaAccessState,
  MediaPermissionStatus,
  ScreenShareSource,
} from '@flexcrew/core/services/voice/types.js';
import { isTrustedApplicationContents } from '../ipcSecurity.js';
import { isAllowedDisplayCaptureOrigin } from './displayCapturePolicy.js';

export { isAllowedDisplayCaptureOrigin };

const ALLOWED_APP_PERMISSIONS = new Set([
  'media',
  'audioCapture',
  'display-capture',
  'mediaKeySystem',
  'notifications',
]);

let pendingScreenSourceId: string | null = null;
let handlersInstalled = false;

function normalizeMediaStatus(raw: string): MediaAccessState {
  if (raw === 'granted' || raw === 'denied' || raw === 'not-determined' || raw === 'restricted') {
    return raw;
  }
  return 'unknown';
}

/**
 * Install scoped Electron media & screen-capture permission handlers.
 * Strictly allows ONLY trusted FlexCrew application windows and denies remote pages (e.g. DataHub tabs).
 */
export function installMediaPermissionHandlers(): void {
  if (handlersInstalled) return;
  handlersInstalled = true;

  const defaultSession = session.defaultSession;

  defaultSession.setPermissionRequestHandler((webContents, permission, callback) => {
    if (!isTrustedApplicationContents(webContents)) {
      callback(false);
      return;
    }
    callback(ALLOWED_APP_PERMISSIONS.has(permission));
  });

  defaultSession.setPermissionCheckHandler((webContents, permission) => {
    if (!webContents || !isTrustedApplicationContents(webContents)) return false;
    return ALLOWED_APP_PERMISSIONS.has(permission);
  });

  defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    const frame = request.frame;
    const isMainFrame = !!frame && frame === frame.top;
    if (!isAllowedDisplayCaptureOrigin(frame?.url ?? '', isMainFrame)) {
      callback({});
      return;
    }

    try {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
      const chosen =
        (pendingScreenSourceId ? sources.find((s) => s.id === pendingScreenSourceId) : undefined) ??
        sources[0];
      pendingScreenSourceId = null;
      if (!chosen) {
        callback({});
        return;
      }
      callback({ video: chosen });
    } catch {
      pendingScreenSourceId = null;
      callback({});
    }
  });
}

/** Bind the user-picked screen/window source right before `getDisplayMedia()` is invoked. */
export function selectPendingScreenSource(sourceId: string): void {
  pendingScreenSourceId = sourceId.trim() || null;
}

/** Read current OS permission status for microphone, camera, and screen recording. */
export function getMediaPermissionStatus(): MediaPermissionStatus {
  if (process.platform !== 'darwin') {
    return { microphone: 'granted', camera: 'granted', screen: 'granted' };
  }
  return {
    microphone: normalizeMediaStatus(systemPreferences.getMediaAccessStatus('microphone')),
    camera: normalizeMediaStatus(systemPreferences.getMediaAccessStatus('camera')),
    screen: normalizeMediaStatus(systemPreferences.getMediaAccessStatus('screen')),
  };
}

/** Prompt the OS for microphone or camera access where supported. */
export async function requestMediaPermission(
  kind: 'microphone' | 'camera' | 'screen'
): Promise<MediaPermissionStatus> {
  if (process.platform === 'darwin') {
    if (kind === 'microphone' || kind === 'camera') {
      try {
        await systemPreferences.askForMediaAccess(kind);
      } catch {
        /* Status read below reports actual outcome. */
      }
    } else if (kind === 'screen') {
      // Calling getSources once triggers macOS Screen Recording prompt when not yet determined.
      try {
        await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } });
      } catch {
        /* Handled via status read below. */
      }
    }
  }
  return getMediaPermissionStatus();
}

/** List screens and windows with compact thumbnails for the explicit user Screen Share picker. */
export async function listScreenShareSources(): Promise<ScreenShareSource[]> {
  const sources = await desktopCapturer.getSources({
    types: ['screen', 'window'],
    thumbnailSize: { width: 320, height: 180 },
    fetchWindowIcons: true,
  });

  return sources
    .filter((source) => Boolean(source.name?.trim()))
    .map((source) => ({
      id: source.id,
      name: source.name,
      kind: source.id.startsWith('screen:') ? 'screen' : 'window',
      thumbnailDataUrl: source.thumbnail.toDataURL(),
      appIconDataUrl: source.appIcon && !source.appIcon.isEmpty() ? source.appIcon.toDataURL() : undefined,
    }));
}

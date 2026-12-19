import { desktopCapturer, session, systemPreferences, webContents as WebContentsApi } from 'electron';
import { is } from '@electron-toolkit/utils';
import type {
  MediaAccessState,
  MediaPermissionStatus,
  ScreenShareSource,
} from '@flexcrew/core/services/voice/types.js';
import { isTrustedApplicationContents, trustScopeOf, type TrustScope } from '../ipcSecurity.js';
import {
  decideDisplayCapture,
  freshPendingSourceId,
  isAllowedDisplayCaptureOrigin,
  type PendingScreenSource,
} from './displayCapturePolicy.js';

export { isAllowedDisplayCaptureOrigin };

/** Permissions the primary application window may use. */
const APPLICATION_PERMISSIONS = new Set([
  'media',
  'audioCapture',
  'display-capture',
  'mediaKeySystem',
  'notifications',
  // Copy buttons (`navigator.clipboard.writeText`). Writing only; reading the clipboard stays denied.
  'clipboard-sanitized-write',
]);

/** The Desktop Crew and the Flex Pilot bar only record microphone audio, for dictation. */
const MICROPHONE_PERMISSIONS = new Set(['media', 'audioCapture']);

let pendingScreenSource: PendingScreenSource | null = null;
let handlersInstalled = false;

function normalizeMediaStatus(raw: string): MediaAccessState {
  if (raw === 'granted' || raw === 'denied' || raw === 'not-determined' || raw === 'restricted') {
    return raw;
  }
  return 'unknown';
}

/**
 * Pure permission policy for one request or check from a FlexCrew-owned top-level frame in
 * `scope`. The app window gets its listed permissions; the Crew and the Flex Pilot bar get the
 * microphone only, never the camera or the screen; everything else is refused.
 */
export function scopePermissionAllowed(
  scope: TrustScope | null,
  permission: string,
  isMainFrame: boolean,
  mediaTypes?: ReadonlyArray<string>
): boolean {
  // Subframes (PDF previews, embedded pages) never get device access.
  if (!scope || !isMainFrame) return false;
  if (scope === 'application') return APPLICATION_PERMISSIONS.has(permission);
  if (scope === 'crew' || scope === 'flex-pilot-bar') {
    if (!MICROPHONE_PERMISSIONS.has(permission)) return false;
    return !mediaTypes || mediaTypes.every((type) => type === 'audio');
  }
  return false;
}

function permissionAllowed(
  contents: Electron.WebContents | null,
  permission: string,
  isMainFrame: boolean,
  mediaTypes?: ReadonlyArray<string>
): boolean {
  return !!contents && scopePermissionAllowed(trustScopeOf(contents), permission, isMainFrame, mediaTypes);
}

/**
 * Install scoped Electron media & screen-capture permission handlers.
 * Only trusted FlexCrew top-level frames get device access; remote pages (e.g. DataHub tabs) and
 * subframes are denied. Screen capture is limited to the application window and an explicit source.
 */
export function installMediaPermissionHandlers(): void {
  if (handlersInstalled) return;
  handlersInstalled = true;

  const defaultSession = session.defaultSession;

  defaultSession.setPermissionRequestHandler((contents, permission, callback, details) => {
    const mediaTypes = 'mediaTypes' in details ? (details.mediaTypes as string[] | undefined) : undefined;
    callback(permissionAllowed(contents, permission, details.isMainFrame, mediaTypes));
  });

  defaultSession.setPermissionCheckHandler((contents, permission, _origin, details) => {
    // A check names one device ('audio' or 'video'); the answer must match the request's rule.
    const mediaType = 'mediaType' in details ? (details.mediaType as string | undefined) : undefined;
    return permissionAllowed(contents, permission, details.isMainFrame, mediaType && mediaType !== 'unknown' ? [mediaType] : undefined);
  });

  defaultSession.setDisplayMediaRequestHandler(async (request, callback) => {
    const frame = request.frame;
    const requester = frame ? WebContentsApi.fromFrame(frame) : undefined;
    const allowed = decideDisplayCapture({
      frameUrl: frame?.url ?? '',
      isMainFrame: !!frame && frame === frame.top,
      senderIsApplication: isTrustedApplicationContents(requester),
      isDev: is.dev,
      devServerUrl: process.env.ELECTRON_RENDERER_URL,
    });
    // A picked source is single-use: consume it whatever the outcome.
    const sourceId = freshPendingSourceId(pendingScreenSource, Date.now());
    pendingScreenSource = null;
    if (!allowed || !sourceId) {
      callback({});
      return;
    }

    try {
      const sources = await desktopCapturer.getSources({ types: ['screen', 'window'] });
      const chosen = sources.find((s) => s.id === sourceId);
      callback(chosen ? { video: chosen } : {});
    } catch {
      callback({});
    }
  });
}

/** Bind the user-picked screen/window source right before `getDisplayMedia()` is invoked (valid ~10s, single use). */
export function selectPendingScreenSource(sourceId: string): void {
  const id = sourceId.trim();
  pendingScreenSource = id ? { id, selectedAt: Date.now() } : null;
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

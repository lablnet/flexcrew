import { isInsidePath } from '@flexcrew/core/utils/isInsidePath.js';
import * as fs from 'node:fs';
import * as path from 'node:path';
import { getAttachmentsRoot } from '@flexcrew/core/services/attachment/attachmentStore.js';
import type { MessageAttachment, MessageAttachmentKind, StagedAttachmentInput } from '@flexcrew/core/types/attachment.js';
import { getFlexCrewHome } from '@flexcrew/core/paths/flexcrewPaths.js';
import { getDesktopAppRoot } from './desktopPaths.js';

/**
 * Validation for already-staged attachments that a renderer sends back with a message
 * (`agent:send-message`, `voice:send-cascade-turn`).
 *
 * Files and images must resolve (after symlinks) inside the current session's attachment store,
 * so a renderer cannot make the agent read arbitrary files by naming them as "already staged".
 * Directory attachments are user-picked folders by design; they must be existing absolute
 * directories (picked through `attachments:pick-directory`).
 *
 * Also validates `attachments:stage-blobs` (`parseStagedBlobs`: contents only, never paths) and
 * `attachments:read-preview` (`resolvePreviewPath`: only files inside the attachment store).
 */

const MAX_ATTACHMENTS = 20;
const MAX_NAME_CHARS = 255;
const MAX_PREVIEW_CHARS = 3_000_000;
const KINDS: ReadonlySet<MessageAttachmentKind> = new Set(['file', 'image', 'directory']);

function realpathOrNull(target: string): string | null {
  try {
    return fs.realpathSync(target);
  } catch {
    return null;
  }
}

function isInside(child: string, parent: string): boolean {
  return isInsidePath(path, parent, child);
}

const pickedDirectoriesBySession = new Map<string, Set<string>>();

/** Record a directory explicitly picked by the user via `attachments:pick-directory`. */
export function registerPickedAttachmentDirectory(sessionName: string, dirPath: string): void {
  const real = realpathOrNull(dirPath);
  if (!real) return;
  let dirs = pickedDirectoriesBySession.get(sessionName);
  if (!dirs) {
    dirs = new Set();
    pickedDirectoriesBySession.set(sessionName, dirs);
  }
  dirs.add(real);
}

/**
 * Validate renderer-supplied staged attachments for `sessionName`. Returns clean copies (unknown
 * fields dropped) or throws with a user-readable reason. `storeRoot` defaults to the desktop store.
 */
export function validateExistingAttachments(
  raw: unknown,
  sessionName: string,
  storeRoot: string = getDesktopAppRoot()
): MessageAttachment[] | undefined {
  if (raw === undefined || raw === null) return undefined;
  if (!Array.isArray(raw)) throw new Error('Attachments must be a list.');
  if (raw.length > MAX_ATTACHMENTS) throw new Error(`Attach at most ${MAX_ATTACHMENTS} items per message.`);
  if (raw.length === 0) return [];

  const storeDir = realpathOrNull(getAttachmentsRoot(storeRoot, sessionName));
  if (!storeDir) throw new Error('The attachment store for this chat is unavailable.');

  return raw.map((item): MessageAttachment => {
    if (!item || typeof item !== 'object') throw new Error('Invalid attachment.');
    const a = item as Record<string, unknown>;
    const { id, name, kind, storedPath } = a;
    if (typeof id !== 'string' || !id || id.length > 128) throw new Error('Invalid attachment id.');
    if (typeof name !== 'string' || !name || name.length > MAX_NAME_CHARS) throw new Error('Invalid attachment name.');
    if (typeof kind !== 'string' || !KINDS.has(kind as MessageAttachmentKind)) throw new Error('Invalid attachment kind.');
    if (typeof storedPath !== 'string' || !path.isAbsolute(storedPath)) throw new Error('Invalid attachment path.');

    const real = realpathOrNull(storedPath);
    if (!real) throw new Error(`Attachment ${name} no longer exists.`);
    const stat = fs.statSync(real);
    if (kind === 'directory') {
      const picked = pickedDirectoriesBySession.get(sessionName);
      if (!stat.isDirectory() || !picked?.has(real)) {
        throw new Error(`Attachment ${name} was not picked as a directory for this chat.`);
      }
    } else if (!stat.isFile() || !isInside(real, storeDir)) {
      throw new Error(`Attachment ${name} was not staged for this chat.`);
    }

    const clean: MessageAttachment = { id, name, kind: kind as MessageAttachmentKind, storedPath: real };
    if (typeof a.mimeType === 'string' && a.mimeType.length <= 128) clean.mimeType = a.mimeType;
    if (typeof a.size === 'number' && Number.isFinite(a.size) && a.size >= 0) clean.size = a.size;
    if (typeof a.sourcePath === 'string' && a.sourcePath.length <= 4096) clean.sourcePath = a.sourcePath;
    if (
      typeof a.previewDataUrl === 'string' &&
      a.previewDataUrl.startsWith('data:image/') &&
      a.previewDataUrl.length <= MAX_PREVIEW_CHARS
    ) {
      clean.previewDataUrl = a.previewDataUrl;
    }
    return clean;
  });
}

const MAX_SESSION_NAME_CHARS = 256;
/** ~25 MB per pasted/uploaded file once decoded (base64 is 4/3 the size). */
const MAX_BLOB_BASE64_CHARS = 34_000_000;
/** ~50 MB across one staging call. */
const MAX_TOTAL_BASE64_CHARS = 68_000_000;
const BASE64 = /^[A-Za-z0-9+/]*={0,2}$/;
const MIME_TYPE = /^[a-z0-9][a-z0-9.+-]{0,63}\/[a-z0-9][a-z0-9.+-]{0,127}$/i;
const BLOB_KINDS: ReadonlySet<MessageAttachmentKind> = new Set(['file', 'image']);

/** Session names are bounded strings; the store sanitises them into a folder name. */
export function parseSessionName(raw: unknown): string {
  if (typeof raw !== 'string' || !raw.trim() || raw.length > MAX_SESSION_NAME_CHARS) {
    throw new Error('Invalid chat name.');
  }
  return raw;
}

/**
 * Validate renderer input for `attachments:stage-blobs` (pasted, dropped or uploaded file contents).
 *
 * Only base64 file/image contents are accepted. `sourcePath` and directory entries are refused:
 * copying files from disk is reserved for the host's own file/folder pickers, so a renderer
 * cannot pull arbitrary files (keys, other users' data) into a chat by naming a path.
 */
export function parseStagedBlobs(raw: unknown): StagedAttachmentInput[] {
  if (!Array.isArray(raw)) throw new Error('Attachments must be a list.');
  if (raw.length === 0) return [];
  if (raw.length > MAX_ATTACHMENTS) throw new Error(`Attach at most ${MAX_ATTACHMENTS} items at once.`);

  let total = 0;
  return raw.map((item): StagedAttachmentInput => {
    if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('Invalid attachment.');
    const a = item as Record<string, unknown>;
    if (a.sourcePath !== undefined) throw new Error('Attachments must be added through the file picker.');
    const { name, data, mimeType, kind } = a;
    if (typeof name !== 'string' || !name.trim() || name.length > MAX_NAME_CHARS) throw new Error('Invalid attachment name.');
    if (typeof data !== 'string' || !data || data.length > MAX_BLOB_BASE64_CHARS || data.length % 4 !== 0 || !BASE64.test(data)) {
      throw new Error(`Attachment ${name.slice(0, 80)} is too large or not valid file data.`);
    }
    total += data.length;
    if (total > MAX_TOTAL_BASE64_CHARS) throw new Error('These attachments are too large to add at once.');

    const clean: StagedAttachmentInput = { name, data };
    if (mimeType !== undefined) {
      if (typeof mimeType !== 'string' || !MIME_TYPE.test(mimeType)) throw new Error('Invalid attachment type.');
      clean.mimeType = mimeType;
    }
    if (kind !== undefined) {
      if (typeof kind !== 'string' || !BLOB_KINDS.has(kind as MessageAttachmentKind)) throw new Error('Invalid attachment kind.');
      clean.kind = kind as MessageAttachmentKind;
    }
    return clean;
  });
}

/**
 * Resolve a path for `attachments:read-preview`. Files must live (after symlinks) inside FlexCrew's
 * attachment store, where every staged file is copied. Directory attachments are user-picked folders
 * anywhere, so they are allowed but only described, never read. Anything else returns null.
 */
export function resolvePreviewPath(
  raw: unknown,
  attachmentsRoot: string = path.join(getFlexCrewHome(), 'attachments')
): { kind: 'file' | 'directory'; path: string } | null {
  if (typeof raw !== 'string' || !raw || raw.length > 4096 || !path.isAbsolute(raw)) return null;
  const real = realpathOrNull(raw);
  if (!real) return null;
  let stat: fs.Stats;
  try {
    stat = fs.statSync(real);
  } catch {
    return null;
  }
  if (stat.isDirectory()) return { kind: 'directory', path: real };
  const root = realpathOrNull(attachmentsRoot);
  if (!root || !stat.isFile() || !isInside(real, root)) return null;
  return { kind: 'file', path: real };
}

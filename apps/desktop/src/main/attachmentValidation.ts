import * as fs from 'node:fs';
import * as path from 'node:path';
import { getAttachmentsRoot } from '@flexcrew/core/services/attachment/attachmentStore.js';
import type { MessageAttachment, MessageAttachmentKind } from '@flexcrew/core/types/attachment.js';
import { getDesktopAppRoot } from './desktopPaths.js';

/**
 * Validation for already-staged attachments that a renderer sends back with a message
 * (`agent:send-message`, `voice:send-cascade-turn`).
 *
 * Files and images must resolve (after symlinks) inside the current session's attachment store,
 * so a renderer cannot make the agent read arbitrary files by naming them as "already staged".
 * Directory attachments are user-picked folders by design; they must be existing absolute
 * directories (the same policy `attachments:pick-directory`/`stage-blobs` apply).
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
  const relative = path.relative(parent, child);
  return !!relative && !relative.startsWith('..') && !path.isAbsolute(relative);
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
      if (!stat.isDirectory()) throw new Error(`Attachment ${name} is not a directory.`);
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

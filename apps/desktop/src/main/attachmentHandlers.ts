import type { BrowserWindow } from 'electron';
import { showOpenDialog } from './dialogUtils.js';
import * as path from 'path';
import {
  stageAttachment,
  stageAttachments,
  readAttachmentBase64,
  readAttachmentText,
  isImageAttachment,
} from '@flexcrew/core/services/attachment/attachmentStore.js';
import type { MessageAttachment, StagedAttachmentInput } from '@flexcrew/core/types/attachment.js';
import { getDesktopAppRoot } from './desktopPaths.js';
import { parseSessionName, parseStagedBlobs, registerPickedAttachmentDirectory, resolvePreviewPath } from './attachmentValidation.js';

function sessionContext(sessionName: string): { storeRoot: string; sessionName: string } {
  return { storeRoot: getDesktopAppRoot(), sessionName };
}

/** Shared folder dialog — same code path as attachment directory pick. */
export async function pickWorkspaceFolderDialog(
  parent: BrowserWindow | undefined,
  title: string,
): Promise<string | null> {
  const result = await showOpenDialog(parent, {
    properties: ['openDirectory'],
    title,
  });
  if (result.canceled || result.filePaths.length === 0) return null;
  return result.filePaths[0]!;
}

export async function pickWorkspaceFoldersDialog(
  parent: BrowserWindow | undefined,
  title: string,
): Promise<string[]> {
  const result = await showOpenDialog(parent, {
    properties: ['openDirectory', 'multiSelections'],
    title,
  });
  if (result.canceled || result.filePaths.length === 0) return [];
  return result.filePaths;
}

export async function pickAttachmentFiles(
  sessionName: string,
  parent?: BrowserWindow,
): Promise<MessageAttachment[]> {
  const result = await showOpenDialog(parent, {
    properties: ['openFile', 'multiSelections'],
    title: 'Add files or photos',
  });
  if (result.canceled || result.filePaths.length === 0) return [];

  const { storeRoot } = sessionContext(sessionName);
  const inputs: StagedAttachmentInput[] = result.filePaths.map((filePath) => ({
    name: path.basename(filePath),
    sourcePath: filePath,
  }));
  return stageAttachments(storeRoot, sessionName, inputs);
}

export async function pickAttachmentDirectory(
  sessionName: string,
  parent?: BrowserWindow,
): Promise<MessageAttachment | null> {
  const dir = await pickWorkspaceFolderDialog(parent, 'Attach directory');
  if (!dir) return null;
  registerPickedAttachmentDirectory(sessionName, dir);
  const { storeRoot } = sessionContext(sessionName);
  return stageAttachment(storeRoot, sessionName, {
    name: path.basename(dir),
    sourcePath: dir,
    kind: 'directory',
  });
}

/**
 * Stage pasted/dropped/uploaded file contents for a chat. Input comes from the renderer, so it is
 * validated here: base64 contents only (no `sourcePath`, no directories) and bounded sizes.
 */
export function stageAttachmentBlobs(sessionName: unknown, blobs: unknown): MessageAttachment[] {
  const name = parseSessionName(sessionName);
  const inputs = parseStagedBlobs(blobs);
  const { storeRoot } = sessionContext(name);
  return stageAttachments(storeRoot, name, inputs);
}

/**
 * Preview an attachment for the chat UI. Only files inside FlexCrew's attachment store are read;
 * directory attachments are described by path, and any other path gets no preview.
 */
export function readAttachmentPreview(storedPath: unknown): {
  dataUrl?: string;
  text?: string;
  isImage: boolean;
} {
  const target = resolvePreviewPath(storedPath);
  if (!target) return { isImage: false };
  if (target.kind === 'directory') {
    return { text: `Directory: ${target.path}`, isImage: false };
  }
  const resolved = target.path;

  const name = path.basename(resolved);
  const isImage = isImageAttachment(name);
  if (isImage) {
    const b64 = readAttachmentBase64(resolved, 2_000_000);
    if (b64) {
      const ext = path.extname(name).toLowerCase();
      const mime = ext === '.png' ? 'image/png'
        : ext === '.gif' ? 'image/gif'
        : ext === '.webp' ? 'image/webp'
        : ext === '.svg' ? 'image/svg+xml'
        : 'image/jpeg';
      return { dataUrl: `data:${mime};base64,${b64}`, isImage: true };
    }
  }

  const text = readAttachmentText(resolved, 8_000);
  return { text: text ?? undefined, isImage: false };
}
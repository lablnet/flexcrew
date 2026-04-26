import { dialog } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import {
  stageAttachment,
  stageAttachments,
  readAttachmentBase64,
  readAttachmentText,
  isImageAttachment,
} from '@agentbuild/core/services/attachmentStore.js';
import type { MessageAttachment, StagedAttachmentInput } from '@agentbuild/core/types/attachment.js';
import { getDesktopAppRoot } from './desktopPaths.js';

function sessionContext(sessionName: string): { storeRoot: string; sessionName: string } {
  return { storeRoot: getDesktopAppRoot(), sessionName };
}

export async function pickAttachmentFiles(sessionName: string): Promise<MessageAttachment[]> {
  const result = await dialog.showOpenDialog({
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

export async function pickAttachmentDirectory(sessionName: string): Promise<MessageAttachment | null> {
  const result = await dialog.showOpenDialog({
    properties: ['openDirectory'],
    title: 'Attach directory',
  });
  if (result.canceled || result.filePaths.length === 0) return null;

  const dir = result.filePaths[0]!;
  const { storeRoot } = sessionContext(sessionName);
  return stageAttachment(storeRoot, sessionName, {
    name: path.basename(dir),
    sourcePath: dir,
    kind: 'directory',
  });
}

export function stageAttachmentBlobs(
  sessionName: string,
  blobs: StagedAttachmentInput[],
): MessageAttachment[] {
  const { storeRoot } = sessionContext(sessionName);
  return stageAttachments(storeRoot, sessionName, blobs);
}

export function readAttachmentPreview(storedPath: string): {
  dataUrl?: string;
  text?: string;
  isImage: boolean;
} {
  const resolved = path.resolve(storedPath);
  if (!fs.existsSync(resolved)) {
    return { isImage: false };
  }

  if (fs.statSync(resolved).isDirectory()) {
    return { text: `Directory: ${resolved}`, isImage: false };
  }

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
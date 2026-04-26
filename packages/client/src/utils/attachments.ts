import type { MessageAttachment } from '@agentbuild/core/types/attachment.js';

export function formatAttachmentSize(bytes?: number): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function attachmentIconLabel(att: MessageAttachment): string {
  if (att.kind === 'directory') return 'Folder';
  if (att.kind === 'image') return 'Image';
  return 'File';
}
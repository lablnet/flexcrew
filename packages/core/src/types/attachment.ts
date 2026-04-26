export type MessageAttachmentKind = 'file' | 'image' | 'directory';

export interface MessageAttachment {
  id: string;
  name: string;
  kind: MessageAttachmentKind;
  mimeType?: string;
  size?: number;
  /** Original path on disk (picker / directory attach). */
  sourcePath?: string;
  /** Path under ~/.agentbuild/attachments/ (files/images) or directory path. */
  storedPath: string;
}

export interface StagedAttachmentInput {
  name: string;
  mimeType?: string;
  /** Base64 payload for pasted/uploaded blobs. */
  data?: string;
  /** Existing file path to copy into the attachment store. */
  sourcePath?: string;
  kind?: MessageAttachmentKind;
}
import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';

/** A screen or window offered in the screenshot picker. */
export interface CaptureSource {
  id: string;
  name: string;
  kind: 'screen' | 'window';
  thumbnailDataUrl: string;
}

export type CaptureSourceList = { status: 'ok'; sources: CaptureSource[] } | { status: 'permission-needed' };

export type CaptureResult =
  | { status: 'captured'; attachments: MessageAttachment[] }
  | { status: 'cancelled' }
  /** macOS has not allowed FlexCrew to record the screen yet. */
  | { status: 'permission-needed' }
  | { status: 'failed'; message: string };

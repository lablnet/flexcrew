import { randomUUID } from 'node:crypto';
import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';

/** Keep Side Chat previews in memory alongside the transcript. */
export function transientPngAttachment(name: string, base64: string): MessageAttachment {
  return { id: randomUUID(), name, kind: 'image', mimeType: 'image/png', storedPath: '',
    previewDataUrl: `data:image/png;base64,${base64}` };
}

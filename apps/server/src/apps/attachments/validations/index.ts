import { z } from 'zod';

export const attachmentParams = z.object({ id: z.uuid() });
export const uploadBody = z.object({
  name: z.string().trim().min(1).max(200),
  mimeType: z.string().trim().max(100).optional(),
  /** Base64 file contents (no data: prefix). */
  data: z.string().min(1),
});
export type AttachmentParams = z.infer<typeof attachmentParams>;
export type UploadBody = z.infer<typeof uploadBody>;

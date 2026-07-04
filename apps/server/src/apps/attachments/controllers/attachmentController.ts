import type { RequestHandler } from 'express';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated } from '../../../core/middleware/validateZod.js';
import type { AttachmentService } from '../service/attachmentService.js';
import type { AttachmentParams, UploadBody } from '../validations/index.js';

export function createAttachmentController(service: AttachmentService): Record<'upload' | 'download' | 'discard', RequestHandler> {
  return {
    upload: async (req, res) => {
      const { body } = getValidated<unknown, unknown, UploadBody>(req);
      const { messageId: _unused, ...attachment } = await service.upload(currentUser(req).id, body);
      res.status(201).json(attachment);
    },

    discard: async (req, res) => {
      const { params } = getValidated<AttachmentParams>(req);
      await service.discard(currentUser(req).id, params.id);
      res.status(204).end();
    },

    download: async (req, res) => {
      const { params } = getValidated<AttachmentParams>(req);
      const { attachment, data } = await service.read(currentUser(req).id, params.id);
      const inline = attachment.kind === 'image';
      res.set({
        'Content-Type': inline ? attachment.mime : 'text/plain; charset=utf-8',
        // Stored files are user content: never let a browser run or render them as part of our origin.
        'Content-Security-Policy': "default-src 'none'; sandbox",
        'Content-Disposition': `${inline ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(attachment.name)}`,
        'Cache-Control': 'private, max-age=3600',
      });
      res.send(data);
    },
  };
}

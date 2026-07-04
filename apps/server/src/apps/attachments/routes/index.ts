import { Router } from 'express';
import type { Container } from '../../../core/container.js';
import { validateZod } from '../../../core/middleware/validateZod.js';
import { createAttachmentController } from '../controllers/attachmentController.js';
import { AttachmentService } from '../service/attachmentService.js';
import { attachmentParams, uploadBody } from '../validations/index.js';

export function createAttachmentService(container: Container): AttachmentService {
  return new AttachmentService(container.db, container.workspaceFs, {
    maxBytes: container.env.ATTACHMENT_MAX_BYTES,
    userQuotaBytes: container.env.ATTACHMENT_USER_QUOTA_BYTES,
    maxPerMessage: 5,
  });
}

export function createAttachmentRouter(container: Container, service = createAttachmentService(container)): Router {
  const c = createAttachmentController(service);
  const router = Router();
  router.post('/', validateZod({ body: uploadBody }), c.upload);
  router.get('/:id', validateZod({ params: attachmentParams }), c.download);
  router.delete('/:id', validateZod({ params: attachmentParams }), c.discard);
  return router;
}

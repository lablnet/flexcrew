import { Router } from 'express';
import type { Container } from '../../../core/container.js';
import { validateZod } from '../../../core/middleware/validateZod.js';
import { createWorkspaceController } from '../controllers/workspaceController.js';
import { WorkspaceService } from '../service/workspaceService.js';
import { createWorkspaceBody, execBody, filesQuery, workspaceParams, writeFileBody } from '../validations/index.js';

export function createWorkspaceService(container: Container): WorkspaceService {
  return new WorkspaceService(container.db, container.workspaceFs, container.sandbox, {
    maxFileBytes: container.env.WORKSPACE_MAX_FILE_BYTES,
    maxFiles: container.env.WORKSPACE_MAX_FILES,
    maxConcurrentExec: container.env.SANDBOX_MAX_CONCURRENT_PER_USER,
  });
}

export function createWorkspaceRouter(container: Container, service = createWorkspaceService(container)): Router {
  const c = createWorkspaceController(service);
  const router = Router();
  router.get('/', c.list);
  router.post('/', validateZod({ body: createWorkspaceBody }), c.create);
  router.patch('/:id', validateZod({ params: workspaceParams, body: createWorkspaceBody }), c.rename);
  router.delete('/:id', validateZod({ params: workspaceParams }), c.remove);
  router.get('/:id/files', validateZod({ params: workspaceParams }), c.files);
  router.get('/:id/file', validateZod({ params: workspaceParams, query: filesQuery }), c.readFile);
  router.put('/:id/file', validateZod({ params: workspaceParams, query: filesQuery, body: writeFileBody }), c.writeFile);
  router.delete('/:id/file', validateZod({ params: workspaceParams, query: filesQuery }), c.deleteFile);
  router.post('/:id/exec', validateZod({ params: workspaceParams, body: execBody }), c.exec);
  return router;
}

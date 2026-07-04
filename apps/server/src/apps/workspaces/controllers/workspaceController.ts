import type { RequestHandler } from 'express';
import { currentUser } from '../../../core/middleware/requireAuth.js';
import { getValidated } from '../../../core/middleware/validateZod.js';
import type { WorkspaceService } from '../service/workspaceService.js';
import type {
  CreateWorkspaceBody, ExecBody, FilesQuery, WorkspaceParams, WriteFileBody,
} from '../validations/index.js';

type Handlers = Record<'list' | 'create' | 'rename' | 'remove' | 'files' | 'readFile' | 'writeFile' | 'deleteFile' | 'exec', RequestHandler>;

export function createWorkspaceController(service: WorkspaceService): Handlers {
  return {
    list: async (req, res) => { res.json({ workspaces: await service.list(currentUser(req).id) }); },
    create: async (req, res) => {
      const { body } = getValidated<unknown, unknown, CreateWorkspaceBody>(req);
      res.status(201).json(await service.create(currentUser(req).id, body.name));
    },
    rename: async (req, res) => {
      const { params, body } = getValidated<WorkspaceParams, unknown, CreateWorkspaceBody>(req);
      res.json(await service.rename(currentUser(req).id, params.id, body.name));
    },
    remove: async (req, res) => {
      const { params } = getValidated<WorkspaceParams>(req);
      await service.remove(currentUser(req).id, params.id);
      res.status(204).end();
    },
    files: async (req, res) => {
      const { params } = getValidated<WorkspaceParams>(req);
      res.json(await service.listFiles(currentUser(req).id, params.id));
    },
    readFile: async (req, res) => {
      const { params, query } = getValidated<WorkspaceParams, FilesQuery>(req);
      res.json(await service.readFile(currentUser(req).id, params.id, query.path));
    },
    writeFile: async (req, res) => {
      const { params, query, body } = getValidated<WorkspaceParams, FilesQuery, WriteFileBody>(req);
      res.json(await service.writeFile(currentUser(req).id, params.id, query.path, body.content));
    },
    deleteFile: async (req, res) => {
      const { params, query } = getValidated<WorkspaceParams, FilesQuery>(req);
      await service.deleteFile(currentUser(req).id, params.id, query.path);
      res.status(204).end();
    },
    exec: async (req, res) => {
      const { params, body } = getValidated<WorkspaceParams, unknown, ExecBody>(req);
      res.json(await service.exec(currentUser(req).id, params.id, body.command));
    },
  };
}

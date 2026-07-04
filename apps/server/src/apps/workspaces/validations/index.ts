import { z } from 'zod';

const id = z.uuid();
export const workspaceParams = z.object({ id });
export const filesQuery = z.object({ path: z.string().min(1).max(512) });
export const createWorkspaceBody = z.object({ name: z.string().trim().min(1).max(120) });
export const writeFileBody = z.object({ content: z.string() });
export const execBody = z.object({ command: z.string().min(1).max(4000) });

export type WorkspaceParams = z.infer<typeof workspaceParams>;
export type FilesQuery = z.infer<typeof filesQuery>;
export type CreateWorkspaceBody = z.infer<typeof createWorkspaceBody>;
export type WriteFileBody = z.infer<typeof writeFileBody>;
export type ExecBody = z.infer<typeof execBody>;

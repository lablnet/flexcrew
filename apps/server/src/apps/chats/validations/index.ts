import { z } from 'zod';

export const chatParams = z.object({ id: z.uuid() });
export const listQuery = z.object({
  archived: z.enum(['true', 'false']).default('false').transform((value) => value === 'true'),
  q: z.string().trim().min(1).max(200).optional(),
});
export const createChatBody = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  model: z.string().trim().min(1).max(200).nullable().optional(),
  workspaceId: z.uuid().nullable().optional(),
});
export const updateChatBody = z.object({
  title: z.string().trim().min(1).max(200).optional(),
  pinned: z.boolean().optional(),
  archived: z.boolean().optional(),
  model: z.string().trim().min(1).max(200).nullable().optional(),
  workspaceId: z.uuid().nullable().optional(),
}).refine((value) => Object.keys(value).length > 0, 'Nothing to update');

export const importChatsBody = z.object({
  conversations: z.array(z.object({
    title: z.string().trim().min(1).max(200),
    messages: z.array(z.object({
      role: z.enum(['user', 'assistant']),
      content: z.string().min(1).max(200_000),
    })).min(1).max(500),
  })).min(1).max(50),
});

export type ChatParams = z.infer<typeof chatParams>;
export type ListQuery = z.infer<typeof listQuery>;
export type CreateChatBody = z.infer<typeof createChatBody>;
export type UpdateChatBody = z.infer<typeof updateChatBody>;
export type ImportChatsBody = z.infer<typeof importChatsBody>;
export const forkBody = z.object({ messageId: z.uuid() });

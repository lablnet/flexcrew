import { z } from 'zod';

export const chatParams = z.object({ chatId: z.uuid() });
export const runParams = z.object({ runId: z.uuid() });
export const startRunBody = z.object({
  /** May be empty when files are attached. */
  message: z.string().trim().max(200_000),
  /** `provider:model`, e.g. `openai:gpt-4o-mini`. Falls back to the chat's saved model. */
  model: z.string().trim().min(3).max(200).optional(),
  /** Replace this earlier user message with `message` (creates a new version of it). */
  editMessageId: z.uuid().optional(),
  /** Plan mode: the agent gets only tools that change nothing and replies with a plan. */
  plan: z.boolean().optional(),
  /** Ids from `POST /api/attachments`, sent along with the message. */
  attachmentIds: z.array(z.uuid()).max(5).optional(),
  /** Optional agent mode to adapt the system prompt. */
  mode: z.enum(['chat', 'code', 'cowork', 'design', 'diagram', 'datahub', 'finance']).optional(),
}).refine((body) => body.message.length > 0 || (body.attachmentIds?.length ?? 0) > 0, { message: 'Write a message or attach a file', path: ['message'] });
export const eventsQuery = z.object({ after: z.coerce.number().int().min(0).optional() });

export type ChatParams = z.infer<typeof chatParams>;
export type RunParams = z.infer<typeof runParams>;
export type StartRunBody = z.infer<typeof startRunBody>;
export type EventsQuery = z.infer<typeof eventsQuery>;

export const selectVersionBody = z.object({ forkId: z.union([z.literal('root'), z.uuid()]), index: z.number().int().min(0).max(10_000) });
export type SelectVersionBody = z.infer<typeof selectVersionBody>;

export const compactBody = z.object({ model: z.string().trim().min(3).max(200).optional() });

export const steerBody = z.object({ text: z.string().trim().min(1).max(4000) });
export const interactionParams = z.object({ runId: z.uuid(), interactionId: z.uuid() });
export const interactionBody = z.object({ answer: z.string().trim().min(1).max(2000) });

export const callSummaryBody = z.object({
  transcript: z.array(z.object({ role: z.enum(['user', 'assistant']), text: z.string().trim().min(1).max(4000) })).min(1).max(400),
  model: z.string().trim().min(3).max(200).optional(),
});

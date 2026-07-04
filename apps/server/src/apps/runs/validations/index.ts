import { z } from 'zod';

export const chatParams = z.object({ chatId: z.uuid() });
export const runParams = z.object({ runId: z.uuid() });
export const startRunBody = z.object({
  message: z.string().trim().min(1).max(200_000),
  /** `provider:model`, e.g. `openai:gpt-4o-mini`. Falls back to the chat's saved model. */
  model: z.string().trim().min(3).max(200).optional(),
});
export const eventsQuery = z.object({ after: z.coerce.number().int().min(0).optional() });

export type ChatParams = z.infer<typeof chatParams>;
export type RunParams = z.infer<typeof runParams>;
export type StartRunBody = z.infer<typeof startRunBody>;
export type EventsQuery = z.infer<typeof eventsQuery>;

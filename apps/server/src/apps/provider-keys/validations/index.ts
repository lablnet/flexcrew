import { z } from 'zod';
import { PROVIDER_IDS } from '../../../core/ports/modelFactory.js';

export const providerParams = z.object({ provider: z.enum(PROVIDER_IDS as [string, ...string[]]) });
export type ProviderParams = z.infer<typeof providerParams>;

export const saveKeyBody = z.object({
  apiKey: z.string().trim().min(1).max(1024).optional(),
  baseUrl: z.string().trim().url().max(300).optional(),
});
export type SaveKeyBody = z.infer<typeof saveKeyBody>;

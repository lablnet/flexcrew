import { z } from 'zod';

export const updateProfileBody = z.object({
  displayName: z.string().trim().min(1).max(80).nullable(),
});
export type UpdateProfileBody = z.infer<typeof updateProfileBody>;

export const deleteAccountBody = z.object({ confirmEmail: z.string().trim().min(3).max(320) });
export type DeleteAccountBody = z.infer<typeof deleteAccountBody>;

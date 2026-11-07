/** The address someone opens to read a shared chat. */
export const shareUrl = (origin: string, token: string): string => `${origin}/s/${token}`;

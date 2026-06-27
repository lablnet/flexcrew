export const MAX_SESSION_TITLE_LENGTH = 80;

/** Collapses whitespace and bounds a user-chosen title; blank means "clear the custom title". */
export function normalizeSessionTitle(title: string | null | undefined): string | null {
  const trimmed = (title ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_SESSION_TITLE_LENGTH);
  return trimmed || null;
}

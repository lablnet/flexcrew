/** A follow-up task an agent suggests; shown as a card with "Start in a new chat" and "Do it here". */
export interface SuggestedTask {
  title: string;
  prompt: string;
  /** Start it in its own Git worktree when it goes to a new Code chat. */
  worktree: boolean;
}

export const SUGGESTED_TASK_LIMITS = { titleChars: 120, promptChars: 8000 } as const;

/** Validate a suggested task (a tool argument, or card data rebuilt from message text). */
export function normalizeSuggestedTask(value: unknown): SuggestedTask | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const title = typeof raw.title === 'string' ? raw.title.replace(/\s+/g, ' ').trim() : '';
  const prompt = typeof raw.prompt === 'string' ? raw.prompt.trim() : '';
  if (!title || !prompt || prompt.length > SUGGESTED_TASK_LIMITS.promptChars) return null;
  // A prompt that starts with a slash would run a command when sent.
  if (prompt.startsWith('/')) return null;
  return { title: title.length > SUGGESTED_TASK_LIMITS.titleChars ? `${title.slice(0, SUGGESTED_TASK_LIMITS.titleChars - 1)}…` : title, prompt, worktree: raw.worktree === true };
}

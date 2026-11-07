const MAX_QUOTE = 2000;

/**
 * One chat message from a review comment on a changed file. The quoted diff sits in a fence longer than any
 * run of backticks inside it, so quoted text can never end the fence early.
 */
export function reviewMessage(path: string, comment: string, diff?: string | null): string {
  const note = comment.trim();
  if (!note) return '';
  const header = `Review comment on \`${path.replace(/`/g, "'")}\`:\n\n${note}`;
  if (!diff?.trim()) return header;
  const quote = diff.length > MAX_QUOTE ? `${diff.slice(0, MAX_QUOTE)}\n…(diff cut)` : diff;
  const longest = Math.max(0, ...(quote.match(/`+/g) ?? []).map((run) => run.length));
  const fence = '`'.repeat(Math.max(3, longest + 1));
  return `${header}\n\nThe diff I am commenting on:\n${fence}diff\n${quote}\n${fence}`;
}

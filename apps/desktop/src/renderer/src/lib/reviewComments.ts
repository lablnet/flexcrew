/**
 * Line comments made in the Changes pane. Pure: adding, removing and turning them into the one
 * message that is sent to the chat. The message goes through the normal queue, so there is no
 * second way to talk to the agent.
 */

export const REVIEW_LIMITS = { comments: 50, noteChars: 2000, quoteLines: 12, quoteLineChars: 240 } as const;

export interface ReviewComment {
  id: string;
  /** File path as shown in the pane. */
  file: string;
  /** First and last line of the selection in the changed file (1-based, inclusive). */
  startLine: number;
  endLine: number;
  /** The lines the comment is about, as they were when it was written. */
  quote: string;
  note: string;
}

export interface CommentDraft {
  file: string;
  startLine: number;
  endLine: number;
  /** Full text of the changed file, to take the quoted lines from. */
  text: string;
  note: string;
}

/** The selected lines, bounded in number and length so a comment stays readable. */
export function quoteLines(text: string, startLine: number, endLine: number): string {
  const lines = text.split('\n');
  const first = Math.max(1, Math.min(startLine, endLine));
  const last = Math.min(lines.length, Math.max(startLine, endLine));
  const picked = lines.slice(first - 1, last);
  const shown = picked.slice(0, REVIEW_LIMITS.quoteLines).map(line =>
    line.length > REVIEW_LIMITS.quoteLineChars ? `${line.slice(0, REVIEW_LIMITS.quoteLineChars)}…` : line);
  if (picked.length > REVIEW_LIMITS.quoteLines) shown.push(`… (${picked.length - REVIEW_LIMITS.quoteLines} more lines)`);
  return shown.join('\n');
}

/** Why a draft cannot be added, or null when it can. */
export function commentProblem(comments: readonly ReviewComment[], draft: CommentDraft): string | null {
  if (!draft.note.trim()) return 'Write what should change.';
  if (draft.note.length > REVIEW_LIMITS.noteChars) return `Keep a comment under ${REVIEW_LIMITS.noteChars.toLocaleString('en-US')} characters.`;
  if (comments.length >= REVIEW_LIMITS.comments) return `Send these ${REVIEW_LIMITS.comments} comments first, then add more.`;
  if (!Number.isInteger(draft.startLine) || !Number.isInteger(draft.endLine) || draft.startLine < 1 || draft.endLine < 1) return 'Select a line first.';
  return null;
}

export function addComment(comments: readonly ReviewComment[], draft: CommentDraft, id: string): ReviewComment[] {
  if (commentProblem(comments, draft)) return [...comments];
  const startLine = Math.min(draft.startLine, draft.endLine);
  const endLine = Math.max(draft.startLine, draft.endLine);
  return [...comments, { id, file: draft.file, startLine, endLine, quote: quoteLines(draft.text, startLine, endLine), note: draft.note.trim() }];
}

export function removeComment(comments: readonly ReviewComment[], id: string): ReviewComment[] {
  return comments.filter(comment => comment.id !== id);
}

export function commentLocation(comment: Pick<ReviewComment, 'file' | 'startLine' | 'endLine'>): string {
  return comment.startLine === comment.endLine ? `${comment.file}:${comment.startLine}` : `${comment.file}:${comment.startLine}-${comment.endLine}`;
}

/** A fence longer than any run of backticks in the quote, so quoted code cannot close it early. */
function fenceFor(text: string): string {
  const longest = Math.max(0, ...[...text.matchAll(/`+/g)].map(match => match[0].length));
  return '`'.repeat(Math.max(3, longest + 1));
}

/**
 * The one message sent for all comments: each with its `file:line`, the quoted lines and the
 * note, grouped by file in the order the files and lines appear.
 */
export function formatReviewMessage(comments: readonly ReviewComment[]): string {
  if (comments.length === 0) return '';
  const ordered = [...comments].sort((a, b) => a.file.localeCompare(b.file) || a.startLine - b.startLine);
  const parts = ordered.map(comment => {
    const fence = fenceFor(comment.quote);
    return `**${commentLocation(comment)}**\n${fence}\n${comment.quote}\n${fence}\n${comment.note}`;
  });
  const heading = comments.length === 1 ? 'Review comment on your changes:' : `${comments.length} review comments on your changes:`;
  return `${heading}\n\n${parts.join('\n\n')}`;
}

/** How many comments each file has, for the file list. */
export function commentCounts(comments: readonly ReviewComment[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const comment of comments) counts[comment.file] = (counts[comment.file] ?? 0) + 1;
  return counts;
}

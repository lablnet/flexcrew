import { isSafeBranchName } from '../gitHost.js';
import { GitHostError } from '../pullRequests.js';

/** A JSON reader that says, in words for the user, which service answered with something unreadable. */
export function jsonParserFor(service: string): (text: string, what: string) => unknown {
  return (text, what) => {
    try {
      return JSON.parse(text);
    } catch {
      throw new GitHostError(`${service} returned ${what} FlexCrew could not read.`);
    }
  };
}

/** The end of a tool's error output as one short line, with `fallback` when it said nothing. */
export function cliFailureText(what: string, stderr: string, fallback: string, lines = 3, maxChars = 400): string {
  return `${what}: ${stderr.trim().split('\n').slice(-lines).join(' ').slice(0, maxChars) || fallback}`;
}

/** A pull request number that is safe to pass as an argument and to put in an address; throws `GitHostError` otherwise. */
export function assertPullRequestNumber(value: number): void {
  if (!Number.isSafeInteger(value) || value < 1 || value > 1_000_000_000) throw new GitHostError('That pull request number cannot be used.');
}

/** A branch name that is safe to pass as an argument and to put in an address; throws `GitHostError` otherwise. */
export function assertSafeBranch(name: string): void {
  if (!isSafeBranchName(name)) throw new GitHostError('That branch name cannot be used.');
}

/**
 * Run `work` for each item with at most `limit` running at once, keeping the order of the results.
 * Over ssh every lookup is a round trip, so the per-item lookups of comments and reviews overlap.
 */
export async function mapLimited<T, R>(items: readonly T[], limit: number, work: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const lane = async () => {
    for (let index = next++; index < items.length; index = next++) results[index] = await work(items[index]!, index);
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return results;
}

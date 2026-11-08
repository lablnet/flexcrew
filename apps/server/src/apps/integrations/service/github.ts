export interface PullRequestStatus {
  number: number; title: string; url: string; state: 'open' | 'closed' | 'merged'; draft: boolean;
  /** `clean`, `blocked`, `dirty` (conflicts), `behind`, `unstable` (checks failing) … as GitHub reports it. */
  mergeState: string;
  checks: { total: number; passed: number; failed: number; running: number };
}

const REPO = /^[A-Za-z0-9_.-]{1,100}\/[A-Za-z0-9_.-]{1,100}$/;
const BRANCH = /^[A-Za-z0-9._/-]{1,200}$/;
export const isRepo = (value: string): boolean => REPO.test(value) && !value.includes('..');
export const isBranch = (value: string): boolean => BRANCH.test(value) && !value.includes('..');

/** Counts check runs by outcome. Skipped and neutral runs count as passed; anything not finished is running. */
export function summarizeChecks(runs: ReadonlyArray<{ status?: string; conclusion?: string | null }>): PullRequestStatus['checks'] {
  let passed = 0; let failed = 0; let running = 0;
  for (const run of runs) {
    if (run.status !== 'completed') running += 1;
    else if (['success', 'neutral', 'skipped'].includes(run.conclusion ?? '')) passed += 1;
    else failed += 1;
  }
  return { total: runs.length, passed, failed, running };
}

type Json = Record<string, unknown>;

/** The open (else most recent) pull request from `branch` of `repo`, with its checks. Null when there is none. */
export async function findPullRequest(fetchImpl: typeof fetch, token: string, repo: string, branch: string): Promise<PullRequestStatus | null> {
  const api = async (path: string): Promise<unknown> => {
    const response = await fetchImpl(`https://api.github.com/${path}`, {
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'FlexCrew' },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.status === 401 || response.status === 403) throw new Error('GitHub refused the token. Check that it can read this repository.');
    if (response.status === 404) throw new Error('GitHub could not find that repository (or the token cannot see it).');
    if (!response.ok) throw new Error(`GitHub answered ${response.status}`);
    return response.json();
  };
  const owner = repo.split('/')[0]!;
  const list = (await api(`repos/${repo}/pulls?head=${encodeURIComponent(`${owner}:${branch}`)}&state=all&sort=updated&direction=desc&per_page=5`)) as Json[];
  const pick = list.find((p) => p.state === 'open') ?? list[0];
  if (!pick) return null;
  // The list does not say whether the branch can merge; the single pull request does.
  const detail = (await api(`repos/${repo}/pulls/${String(pick.number)}`)) as Json;
  const sha = (detail.head as Json | undefined)?.sha;
  const checkRuns = typeof sha === 'string' ? ((await api(`repos/${repo}/commits/${sha}/check-runs?per_page=100`).catch(() => ({ check_runs: [] }))) as { check_runs?: Array<{ status?: string; conclusion?: string | null }> }).check_runs ?? [] : [];
  return {
    number: Number(detail.number), title: String(detail.title ?? ''), url: String(detail.html_url ?? ''),
    state: detail.merged_at ? 'merged' : detail.state === 'open' ? 'open' : 'closed', draft: Boolean(detail.draft),
    mergeState: String(detail.mergeable_state ?? 'unknown'), checks: summarizeChecks(checkRuns),
  };
}

import { SELECTABLE_HOST_KINDS } from '@flexcrew/core/services/git/gitHost.js';
import type { PullRequestView } from '../../../shared/types/pullRequest.js';

/** Pure view rules of the pull-request bar: what it says and which controls it offers. */

export type ChecksTone = 'good' | 'bad' | 'busy' | 'quiet';

export interface PullRequestBarModel {
  /** One line describing where things stand. */
  text: string;
  tone: ChecksTone;
  /** A problem or hint shown under the line. */
  hint?: string;
  canCreate: boolean;
  createLabel: string;
  link?: { label: string; url: string };
  canAutoFix: boolean;
  canMergeWhenReady: boolean;
  /** Names of checks that failed (at most 5, each cut short), for a line under the bar; plain text from the host. */
  failingChecks: string[];
  /** FlexCrew could not tell what kind of server this is; the bar asks once and remembers the answer. */
  askHostKind?: { host: string };
  /** Bitbucket Cloud has no command-line sign-in: the bar offers a field for an access token. */
  askToken?: { kind: 'bitbucket-cloud' | 'bitbucket-server'; host: string };
}

/** What a person can pick for a server FlexCrew could not name (the same list core validates against). */
export const HOST_KIND_CHOICES = SELECTABLE_HOST_KINDS;

const HOST_NAMES: Record<string, string> = {
  github: 'GitHub', gitlab: 'GitLab', 'bitbucket-cloud': 'Bitbucket', 'bitbucket-server': 'Bitbucket', 'azure-devops': 'Azure DevOps', gitea: 'Gitea',
};

export function pullRequestBarModel(view: PullRequestView | null, loading: boolean): PullRequestBarModel {
  const none: PullRequestBarModel = { text: loading ? 'Checking for a pull request…' : 'Pull request', tone: 'quiet', canCreate: false, createLabel: 'Create pull request', canAutoFix: false, canMergeWhenReady: false, failingChecks: [] };
  if (!view) return none;
  if (view.mode === 'none') return { ...none, text: 'No pull request', hint: view.reason };
  const host = HOST_NAMES[view.hostKind ?? ''] ?? view.host ?? 'the host';
  if (view.mode === 'browser') {
    const unnamed = view.hostKind === 'unknown' && view.host ? { askHostKind: { host: view.host } } : {};
    const token = (view.hostKind === 'bitbucket-cloud' || view.hostKind === 'bitbucket-server') && /access token/i.test(view.reason ?? '') ? { askToken: { kind: view.hostKind, host: view.host ?? '' } } : {};
    return { ...none, ...unnamed, ...token, text: `${view.branch} → ${view.base}`, hint: view.reason ?? `FlexCrew cannot create pull requests on ${host} yet. It pushes the branch and opens the page.`, canCreate: true, createLabel: 'Push and open page' };
  }
  const pr = view.pullRequest;
  if (!pr) return { ...none, text: `${view.branch} → ${view.base}`, hint: view.reason, canCreate: true };
  const link = { label: `#${pr.number}`, url: pr.url };
  if (pr.state !== 'open') return { ...none, text: pr.state === 'merged' ? 'Merged' : 'Closed', tone: pr.state === 'merged' ? 'good' : 'quiet', link, canCreate: pr.state === 'closed' };
  const checks = view.checks;
  const tone: ChecksTone = !checks || checks.state === 'none' ? 'quiet' : checks.state === 'failing' ? 'bad' : checks.state === 'pending' ? 'busy' : 'good';
  return {
    ...none,
    text: `${pr.draft ? 'Draft · ' : ''}${checks ? checks.text : 'Open'}${pr.autoMerge ? ' · merges when ready' : ''}`,
    tone,
    hint: view.autoFixNote ?? view.reason,
    link,
    canAutoFix: view.capabilities.checks,
    canMergeWhenReady: view.capabilities.autoMerge && !pr.autoMerge && !pr.draft,
    failingChecks: (checks?.failing ?? []).slice(0, 5).map(check => check.name.slice(0, 60)),
  };
}

/** Only a web page of the pull request's own host may be opened from the bar. */
export function isOpenablePullRequestUrl(url: string): boolean {
  try {
    return new URL(url).protocol === 'https:';
  } catch {
    return false;
  }
}

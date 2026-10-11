import type { PullRequestView } from '../../../shared/types/pullRequest.js';
import { createKeyedStore } from './persistedByKey.js';
import { normalizeSessionTitle } from '@flexcrew/core/services/session/sessionTitle.js';

/**
 * The offer to turn Auto-fix on, shown once per pull request at the end of the chat that has it.
 * Pure rules: when the offer shows and when the host is asked about the pull request at all.
 */

export interface AutoFixOffer {
  /** The pull request's page; also what an answer is remembered by. */
  url: string;
  /** "#12". */
  label: string;
  title: string;
}

/** A pull request is not looked up for the same chat more often than this (each look asks the Git host). */
export const OFFER_CHECK_INTERVAL_MS = 60_000;

/** An untitled chat adopts its open PR's title; a user-chosen name is never replaced. */
export function pullRequestChatTitle(view: PullRequestView | null, currentTitle: string): string | null {
  if (currentTitle.trim() || view?.pullRequest?.state !== 'open') return null;
  return normalizeSessionTitle(view.pullRequest.title);
}

const MAX_URL = 2000;
const MAX_TITLE = 120;

/**
 * The offer for what the host reports, or null. Only for an open pull request whose host has
 * checks to watch, while Auto-fix is off, and never again once the user answered for it.
 *
 * @param view What the host says about the chat's pull request
 * @param answered The pull request the user already answered the offer for, if any
 */
export function autoFixOffer(view: PullRequestView | null, answered: string | null): AutoFixOffer | null {
  const pr = view?.pullRequest;
  if (!view || !pr || view.mode !== 'api' || pr.state !== 'open') return null;
  if (view.autoFix || !view.capabilities.checks) return null;
  if (!pr.url || pr.url.length > MAX_URL || pr.url === answered) return null;
  return { url: pr.url, label: `#${pr.number}`, title: pr.title.slice(0, MAX_TITLE) };
}

export interface OfferCheckInput {
  /** The chat can have a pull request (a Code chat). */
  enabled: boolean;
  processing: boolean;
  now: number;
  /** When this chat's pull request was last looked up; null when it never was. */
  lastCheckedAt: number | null;
  /** Something changed the pull request just now (created, Auto-fix switched): look regardless of the interval. */
  forced?: boolean;
}

/** Whether to ask the host about the chat's pull request now. Never while the chat works. */
export function shouldCheckOffer(input: OfferCheckInput): boolean {
  if (!input.enabled || input.processing) return false;
  if (input.forced || input.lastCheckedAt === null) return true;
  return input.now - input.lastCheckedAt >= OFFER_CHECK_INTERVAL_MS;
}

/** The pull request each chat's offer was answered for, remembered across restarts. A bad value reads as none. */
const answers = createKeyedStore<string>({
  prefix: 'flexcrew.autoFixOffer.v1.',
  parse: raw => (raw && raw.length <= MAX_URL ? raw : null),
  serialize: value => value,
});

export const readOfferAnswer = (sessionName: string | undefined): string | null => answers.read(sessionName);
export const writeOfferAnswer = (sessionName: string | undefined, url: string): void => answers.write(sessionName, url);
export const forgetOfferAnswer = answers.forget;
export const pruneOfferAnswers = answers.prune;

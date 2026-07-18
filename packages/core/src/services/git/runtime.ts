import { createGhAdapter } from './adapters/ghAdapter.js';
import { createGlabAdapter } from './adapters/glabAdapter.js';
import { nodeCliRunner } from './adapters/nodeCli.js';
import type { GitHostKind } from './gitHost.js';
import type { CliRunner, GitHostPort } from './pullRequests.js';

/**
 * Composition root: the adapter for a kind of host, or null when FlexCrew has none for it yet
 * (the caller then pushes the branch and opens the host's "new pull request" page).
 */
export function gitHostAdapter(kind: GitHostKind, run: CliRunner = nodeCliRunner): GitHostPort | null {
  if (kind === 'github') return createGhAdapter(run);
  if (kind === 'gitlab') return createGlabAdapter(run);
  return null;
}

export { nodeCliRunner };

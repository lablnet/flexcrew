import { createAzureAdapter } from './adapters/azureAdapter.js';
import { createBitbucketAdapter } from './adapters/bitbucketAdapter.js';
import { createBitbucketServerAdapter } from './adapters/bitbucketServerAdapter.js';
import { createGiteaAdapter } from './adapters/giteaAdapter.js';
import { createGhAdapter } from './adapters/ghAdapter.js';
import { createGlabAdapter } from './adapters/glabAdapter.js';
import { nodeCliRunner } from './adapters/nodeCli.js';
import type { GitHostKind, GitRemote } from './gitHost.js';
import type { CliRunner, GitHostPort } from './pullRequests.js';

/**
 * Composition root: the adapter for a kind of host, or null when FlexCrew has none for it yet
 * (the caller then pushes the branch and opens the host's "new pull request" page).
 */
export function gitHostAdapter(
  kind: GitHostKind,
  remote?: GitRemote,
  run: CliRunner = nodeCliRunner,
  token: (kind: GitHostKind, host?: string) => string | undefined = kind => (kind === 'bitbucket-server' ? process.env.BITBUCKET_SERVER_TOKEN : process.env.BITBUCKET_ACCESS_TOKEN),
): GitHostPort | null {
  if (kind === 'github') return createGhAdapter(run);
  if (kind === 'gitlab') return createGlabAdapter(run);
  // The others need to know the repository, so without the remote there is no adapter.
  if (!remote) return null;
  if (kind === 'gitea') return createGiteaAdapter(run, remote);
  if (kind === 'azure-devops') return createAzureAdapter(run, remote);
  if (kind === 'bitbucket-cloud') return createBitbucketAdapter(run, remote, () => token(kind, remote.host));
  if (kind === 'bitbucket-server') return createBitbucketServerAdapter(run, remote, () => token(kind, remote.host));
  return null;
}

export { nodeCliRunner };

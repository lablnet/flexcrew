import { GitHostError, type CliRunner } from '../pullRequests.js';

/** A value inside a curl config file's double quotes (`-K -`), so the token and body never reach the process list. */
export function curlQuote(value: string): string {
  return `"${value.replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/\n/g, '\\n').replace(/\r/g, '\\r').replace(/\t/g, '\\t')}"`;
}

export interface CurlRequest {
  url: string;
  method?: 'GET' | 'POST';
  body?: unknown;
  query?: Record<string, string>;
  accept?: string;
}

/**
 * A REST caller over `curl` for hosts with no command-line sign-in. The token and the body travel on
 * curl's stdin config, never in an argument (so never in the process list), and an error never echoes the token.
 */
export function createCurlCaller(run: CliRunner, token: () => string | undefined, noToken: string) {
  return async (cwd: string, request: CurlRequest, what: string): Promise<string> => {
    const secret = token();
    if (!secret) throw new GitHostError(noToken);
    const lines = [`url = ${curlQuote(request.url)}`, `header = ${curlQuote(`Authorization: Bearer ${secret}`)}`, `header = ${curlQuote(`Accept: ${request.accept ?? 'application/json'}`)}`];
    if (request.method === 'POST') lines.push('request = "POST"', `header = ${curlQuote('Content-Type: application/json')}`, `data = ${curlQuote(JSON.stringify(request.body ?? {}))}`);
    for (const [key, value] of Object.entries(request.query ?? {})) lines.push(`data-urlencode = ${curlQuote(`${key}=${value}`)}`);
    if (request.query && request.method !== 'POST') lines.push('get');
    // `-f` makes an HTTP error fail the command; `-sS` keeps the message but hides the progress meter.
    const result = await run('curl', ['-sS', '-f', '--max-time', '30', '-K', '-'], { cwd, input: `${lines.join('\n')}\n` });
    if (result.missing) throw new GitHostError('curl is not installed, and FlexCrew needs it to talk to this host.');
    if (result.code !== 0) throw new GitHostError(`${what}: ${result.stderr.trim().split('\n').slice(-2).join(' ').replaceAll(secret, '***').slice(0, 300) || 'the request failed.'}`);
    return result.stdout;
  };
}

/**
 * Turns whatever a model provider threw into a short message that is safe to show the user.
 * Raw provider errors can carry base URLs, request ids or fragments of credentials, so they are logged by the
 * caller and never stored on the run or streamed to the client.
 */
export function describeRunFailure(error: unknown): string {
  const status = statusOf(error);
  const text = error instanceof Error ? `${error.message} ${causeText(error)}` : '';

  if (status === 401 || status === 403) return 'The model provider rejected your API key. Check it in Settings.';
  if (status === 404) return 'The model provider does not know this model. Check the model name.';
  if (status === 429) return 'The model provider is rate limiting you or your quota is used up. Try again in a moment.';
  if (status === 413 || /context.{0,20}(length|window)|maximum.{0,20}tokens|too many tokens|too long/i.test(text)) {
    return 'This conversation is too long for the model. Start a new chat or shorten your message.';
  }
  if (status !== null && status >= 500) return 'The model provider had a problem. Try again in a moment.';
  if (/blocked:|ENOTFOUND|ECONNREFUSED|ECONNRESET|ETIMEDOUT|timed? ?out|connection error|fetch failed|socket/i.test(text)) {
    return 'Could not reach the model provider. Check the base URL and try again.';
  }
  return 'The model provider returned an error. Try again, or pick another model.';
}

function statusOf(error: unknown): number | null {
  if (typeof error !== 'object' || error === null) return null;
  const { status, statusCode } = error as { status?: unknown; statusCode?: unknown };
  const value = typeof status === 'number' ? status : typeof statusCode === 'number' ? statusCode : null;
  return value;
}

function causeText(error: Error): string {
  const { cause } = error as { cause?: unknown };
  return cause instanceof Error ? `${cause.message} ${(cause as { code?: string }).code ?? ''}` : '';
}

export type DataHubErrorCode = 'CANCELLED' | 'TIMEOUT' | 'PAGE_CHANGED';

/** Carry a stable failure category through browser execution and persistent run history. */
export class DataHubOperationError extends Error {
  constructor(
    public readonly code: DataHubErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'DataHubOperationError';
  }
}

/** Classify only explicit cancellation/timeouts; ordinary extraction errors remain failed runs. */
export function runFailureStatus(error: unknown): 'cancelled' | 'timed_out' | 'failed' {
  const code = (error as { code?: string } | null)?.code;
  return code === 'CANCELLED' ? 'cancelled' : code === 'TIMEOUT' ? 'timed_out' : 'failed';
}

import { pino, type Logger } from 'pino';
import type { Env } from '../../core/config/env.js';

export type { Logger };

/** Secrets that must never reach logs, even when a handler logs a whole request. */
const REDACTED_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'res.headers["set-cookie"]',
  '*.apiKey',
  '*.password',
  '*.token',
];

/**
 * Builds the process logger. JSON in production (for log aggregators),
 * human-readable in development, silent when the level says so (tests).
 */
export function createLogger(env: Pick<Env, 'NODE_ENV' | 'LOG_LEVEL'>): Logger {
  return pino({
    level: env.LOG_LEVEL,
    redact: { paths: REDACTED_PATHS, censor: '[redacted]' },
    ...(env.NODE_ENV === 'development'
      ? { transport: { target: 'pino-pretty', options: { colorize: true, translateTime: 'HH:MM:ss' } } }
      : {}),
  });
}

import type { Logger } from 'pino';
import type { AuthUser } from '../ports/auth.js';

declare global {
  namespace Express {
    interface Request {
      /** Correlation id (propagated from `x-request-id` or generated). */
      id: string;
      /** Set by `requireAuth`. */
      user?: AuthUser;
      /** Logger bound to this request's id. */
      log: Logger;
      /** Input parsed by `validateZod`; Express 5 makes `req.query` read-only, so it lives here. */
      validated?: {
        params?: unknown;
        query?: unknown;
        body?: unknown;
      };
    }
  }
}

export {};

import { timingSafeEqual } from 'node:crypto';
import express, { type Application, type ErrorRequestHandler, type RequestHandler } from 'express';
import { z } from 'zod';
import { ApiError } from '../core/errors/ApiError.js';
import type { Sandbox } from '../core/ports/sandbox.js';
import { safeRelativePath } from '../core/utils/paths.js';

export interface RunnerOptions {
  sandbox: Sandbox;
  /** Shared secret the API presents. Without it nobody should be able to run commands here. */
  token: string;
  /** Simultaneous commands this runner accepts; extra requests get 503 so the API can tell the user to retry. */
  maxConcurrent: number;
  maxPayloadBytes: number;
  maxTimeoutMs: number;
}

const bodySchema = z.object({
  command: z.string().min(1).max(4000),
  timeoutMs: z.number().int().positive(),
  maxFileBytes: z.number().int().positive(),
  files: z.array(z.object({ path: z.string().max(512), data: z.string() })).max(5000),
});

const equal = (a: string, b: string): boolean => {
  const left = Buffer.from(a); const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
};

/**
 * The sandbox runner: a tiny HTTP service in front of a container engine. It is the only deployable that needs
 * Docker access (a very privileged capability), so it runs on its own host and trusts nothing it receives:
 * the token is checked in constant time, paths are re-validated, and sizes and concurrency are capped.
 */
export function createRunnerApp(options: RunnerOptions): Application {
  const app = express();
  app.disable('x-powered-by');
  let active = 0;

  const authenticate: RequestHandler = (req, _res, next) => {
    const header = req.get('authorization') ?? '';
    next(header.startsWith('Bearer ') && equal(header.slice(7), options.token) ? undefined : ApiError.unauthorized());
  };

  app.get('/health', (_req, res) => { res.json({ status: 'ok', active }); });

  app.post('/run', authenticate, express.json({ limit: options.maxPayloadBytes }), async (req, res, next) => {
    try {
      const parsed = bodySchema.safeParse(req.body);
      if (!parsed.success) throw ApiError.validation(z.flattenError(parsed.error));
      if (active >= options.maxConcurrent) throw new ApiError('Runner is busy', 503, 'busy');

      const files = new Map<string, Buffer>();
      for (const file of parsed.data.files) files.set(safeRelativePath(file.path), Buffer.from(file.data, 'base64'));

      active += 1;
      try {
        const result = await options.sandbox.run({
          files, command: parsed.data.command, timeoutMs: Math.min(parsed.data.timeoutMs, options.maxTimeoutMs), maxFileBytes: parsed.data.maxFileBytes,
        });
        res.json({ ...result, files: [...result.files].map(([path, data]) => ({ path, data: data.toString('base64') })) });
      } finally {
        active -= 1;
      }
    } catch (error) {
      next(error);
    }
  });

  const onError: ErrorRequestHandler = (error, _req, res, next) => {
    if (res.headersSent) { next(error); return; }
    if (error instanceof ApiError) res.status(error.statusCode).json({ error: { code: error.code, message: error.message } });
    else if (typeof error === 'object' && error && 'status' in error && (error as { status: number }).status === 413) res.status(413).json({ error: { code: 'too_large', message: 'Payload too large' } });
    else res.status(500).json({ error: { code: 'internal_error', message: 'Runner error' } });
  };
  app.use(onError);
  return app;
}

import type { RequestHandler } from 'express';
import { z, type ZodType } from 'zod';
import { ApiError } from '../errors/ApiError.js';

interface RequestSchemas {
  params?: ZodType;
  query?: ZodType;
  body?: ZodType;
}

/**
 * Validates `params`, `query` and `body` against zod schemas (untrusted input stops here).
 * Parsed values are exposed as `req.validated` — never read the raw request in controllers.
 */
export function validateZod(schemas: RequestSchemas): RequestHandler {
  return (req, _res, next) => {
    const parts = {
      params: schemas.params ?? z.unknown(),
      query: schemas.query ?? z.unknown(),
      body: schemas.body ?? z.unknown(),
    };

    const result = z.object(parts).safeParse({ params: req.params, query: req.query, body: req.body });
    if (!result.success) {
      next(ApiError.validation(z.flattenError(result.error)));
      return;
    }
    req.validated = result.data;
    next();
  };
}

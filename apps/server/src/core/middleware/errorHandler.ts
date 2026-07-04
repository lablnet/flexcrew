import type { ErrorRequestHandler, RequestHandler } from 'express';
import { ApiError } from '../errors/ApiError.js';

/** Terminal handler for requests that matched no route. */
export const notFoundHandler: RequestHandler = (_req, _res, next) => {
  next(ApiError.notFound('Route not found'));
};

/** Malformed JSON bodies surface from `express.json()` as errors with this shape. */
function isBodyParserError(error: unknown): error is { status: number; type: string } {
  return typeof error === 'object' && error !== null && 'type' in error && 'status' in error;
}

/**
 * Single place that turns errors into responses.
 * `ApiError`s are expected and returned as-is; anything else is a bug, logged in full
 * but reported to the client as a generic 500 so internals never leak.
 */
export const errorHandler: ErrorRequestHandler = (error, req, res, next) => {
  if (res.headersSent) {
    // Streaming responses (SSE) can fail midway; the only safe move is to let Express close the socket.
    next(error);
    return;
  }

  if (error instanceof ApiError) {
    res.status(error.statusCode).json({ error: { code: error.code, message: error.message, details: error.details } });
    return;
  }

  if (isBodyParserError(error) && error.status >= 400 && error.status < 500) {
    res.status(error.status).json({ error: { code: 'invalid_body', message: 'Request body could not be parsed' } });
    return;
  }

  req.log.error({ err: error }, 'http.unhandled_error');
  res.status(500).json({ error: { code: 'internal_error', message: 'Internal server error' } });
};

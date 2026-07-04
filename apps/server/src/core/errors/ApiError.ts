/**
 * An expected, client-facing failure. Anything that is not an `ApiError`
 * is treated as a bug and reported to the client as a generic 500.
 */
export class ApiError extends Error {
  constructor(
    message: string,
    readonly statusCode: number = 500,
    readonly code: string = 'internal_error',
    readonly details?: unknown,
  ) {
    super(message);
    this.name = 'ApiError';
  }

  static badRequest(message: string, details?: unknown): ApiError {
    return new ApiError(message, 400, 'bad_request', details);
  }

  static validation(details: unknown): ApiError {
    return new ApiError('Validation failed', 400, 'validation_error', details);
  }

  static unauthorized(message = 'Authentication required'): ApiError {
    return new ApiError(message, 401, 'unauthorized');
  }

  static forbidden(message = 'You do not have access to this resource'): ApiError {
    return new ApiError(message, 403, 'forbidden');
  }

  static notFound(message = 'Resource not found'): ApiError {
    return new ApiError(message, 404, 'not_found');
  }

  static conflict(message: string): ApiError {
    return new ApiError(message, 409, 'conflict');
  }
}

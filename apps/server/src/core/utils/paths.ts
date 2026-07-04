import { ApiError } from '../errors/ApiError.js';

const MAX_PATH_LENGTH = 512;
const MAX_SEGMENT_LENGTH = 255;

/**
 * Validates a user/agent supplied workspace path and returns it normalized (`a/b/c.txt`).
 * Rejects anything that could escape the workspace or confuse storage keys: absolute paths,
 * `..`, backslashes, control characters, empty and over-long segments.
 */
export function safeRelativePath(input: unknown): string {
  if (typeof input !== 'string' || !input.trim()) throw ApiError.badRequest('path is required');
  if (input.length > MAX_PATH_LENGTH) throw ApiError.badRequest('path is too long');
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f\\]/.test(input)) throw ApiError.badRequest('path contains invalid characters');
  if (input.startsWith('/')) throw ApiError.badRequest('path must be relative');

  const segments: string[] = [];
  for (const segment of input.split('/')) {
    if (segment === '' || segment === '.') continue;
    if (segment === '..') throw ApiError.badRequest('path must stay inside the workspace');
    if (segment.length > MAX_SEGMENT_LENGTH) throw ApiError.badRequest('path segment is too long');
    segments.push(segment);
  }
  if (!segments.length) throw ApiError.badRequest('path is required');
  return segments.join('/');
}

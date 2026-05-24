/**
 * Shared JSON persistence helpers for file-backed stores across FlexCrew.
 * Provides safe parsing, fallbacks, and crash-proof atomic writes with permission controls.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { ZodType } from 'zod';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';

export function desktopStorePath(filename: string): string {
  const dir = path.join(getFlexCrewHome(), 'desktop');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, filename);
}

export interface ReadJsonOptions<T> {
  fallback?: T;
  schema?: ZodType<T>;
  throwOnCorrupt?: boolean;
}

/**
 * Safely parse a JSON string with an optional fallback.
 */
export function safeParseJson<T>(raw: string, fallback?: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch (error) {
    if (fallback !== undefined) return fallback;
    throw error;
  }
}

/**
 * Safely read and parse a JSON file, optionally validating against a Zod schema.
 * Returns `options.fallback` when the file does not exist.
 * If `throwOnCorrupt` is true, a malformed JSON file will throw even if `fallback` is provided.
 */
export function readJsonFile<T>(filePath: string, fallbackOrOptions?: T | ReadJsonOptions<T>): T {
  const options: ReadJsonOptions<T> =
    fallbackOrOptions !== null &&
    typeof fallbackOrOptions === 'object' &&
    ('fallback' in fallbackOrOptions || 'schema' in fallbackOrOptions || 'throwOnCorrupt' in fallbackOrOptions)
      ? (fallbackOrOptions as ReadJsonOptions<T>)
      : { fallback: fallbackOrOptions as T };

  if (!fs.existsSync(filePath)) {
    if (options.fallback !== undefined) return options.fallback;
    throw new Error(`File not found: ${filePath}`);
  }

  try {
    const raw = fs.readFileSync(filePath, 'utf-8');
    const parsed = JSON.parse(raw) as T;
    if (options.schema) {
      return options.schema.parse(parsed);
    }
    return parsed;
  } catch (error) {
    if (options.throwOnCorrupt) {
      throw error;
    }
    if (options.fallback !== undefined) return options.fallback;
    throw error;
  }
}

export interface WriteJsonOptions {
  mode?: number;
  pretty?: boolean;
}

/**
 * Atomically write data to a file using a temporary file and rename.
 * Prevents partially written or corrupted files on crash or interruption.
 */
export function writePrivateFile(
  filename: string,
  data: string | Uint8Array,
  mode: number = 0o600
): void {
  fs.mkdirSync(path.dirname(filename), { recursive: true, mode: 0o700 });
  const temporary = `${filename}.${randomUUID()}.tmp`;
  try {
    fs.writeFileSync(temporary, data, { mode, flag: 'wx' });
    fs.renameSync(temporary, filename);
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

/**
 * Atomically write a JSON document to disk.
 */
export function writeJsonFile<T>(
  filePath: string,
  data: T,
  options?: WriteJsonOptions
): void {
  const pretty = options?.pretty ?? true;
  const mode = options?.mode ?? 0o644;
  const json = pretty ? JSON.stringify(data, null, 2) + '\n' : JSON.stringify(data);
  writePrivateFile(filePath, json, mode);
}

export function nowIso(): string {
  return new Date().toISOString();
}
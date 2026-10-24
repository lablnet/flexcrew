import * as fs from 'node:fs';
import * as path from 'node:path';
import type { Workspace } from '../../workspace/Workspace.js';

function canonicalOrResolved(target: string): string {
  const resolved = path.resolve(target);
  try {
    return fs.realpathSync(resolved);
  } catch {
    const parent = path.dirname(resolved);
    if (parent !== resolved) {
      return path.join(canonicalOrResolved(parent), path.basename(resolved));
    }
    return resolved;
  }
}

function isContainedIn(root: string, candidate: string): boolean {
  const base = canonicalOrResolved(root);
  const target = canonicalOrResolved(candidate);
  return target === base || target.startsWith(base + path.sep);
}

/**
 * Resolve a deliverable output path strictly inside `<workspace>/outputs/`,
 * rejecting traversal, symlink escapes, and ignored/out-of-scope paths.
 */
export function resolveCoworkOutputPath(
  ws: Workspace,
  filename: string,
): { ok: true; outputsDir: string; outPath: string } | { ok: false; error: string } {
  if (!filename || filename.includes('\0')) {
    return { ok: false, error: '[DENIED] Invalid output filename.' };
  }
  const outputsDir = path.resolve(ws.root, 'outputs');
  const outPath = path.resolve(outputsDir, filename);
  if (
    !isContainedIn(outputsDir, outPath)
    || (typeof ws.isInScope === 'function' && !ws.isInScope(outPath))
    || (typeof ws.isIgnored === 'function' && ws.isIgnored(outPath))
  ) {
    return { ok: false, error: `[DENIED] Output path escapes outputs/ or is outside workspace scope: ${filename}` };
  }
  if (!fs.existsSync(outputsDir)) {
    fs.mkdirSync(outputsDir, { recursive: true });
  }
  const parentDir = path.dirname(outPath);
  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }
  return { ok: true, outputsDir, outPath };
}

/**
 * Resolve a directory strictly inside the workspace root, rejecting traversal and ignored paths.
 */
export function resolveCoworkDirectory(
  ws: Workspace,
  directory: string,
): { ok: true; absPath: string } | { ok: false; error: string } {
  if (!directory || directory.includes('\0')) {
    return { ok: false, error: '[DENIED] Invalid directory path.' };
  }
  const absPath = path.resolve(ws.root, directory);
  if (
    !isContainedIn(ws.root, absPath)
    || (typeof ws.isInScope === 'function' && !ws.isInScope(absPath))
    || (typeof ws.isIgnored === 'function' && ws.isIgnored(absPath))
  ) {
    return { ok: false, error: `[DENIED] Directory is outside permitted workspace scope: ${directory}` };
  }
  return { ok: true, absPath };
}

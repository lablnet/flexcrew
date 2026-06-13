import * as fs from 'fs';
import * as path from 'path';

import { protectSkillFile } from './SkillProtection.js';
import type { SkillMeta } from '../../types/skill.js';

const MAX_RESOURCE_BYTES = 100 * 1024;
const MAX_LISTED_FILES = 200;

/** Directory holding a skill's bundled files, or null for single-file skills. */
export function skillRootDir(skill: SkillMeta): string | null {
  return path.basename(skill.path) === 'SKILL.md' ? path.dirname(skill.path) : null;
}

function walk(dir: string, base: string, out: string[]): void {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (out.length >= MAX_LISTED_FILES) return;
    if (entry.name.startsWith('.') || entry.name === '__pycache__') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, base, out);
    else if (entry.isFile()) out.push(path.relative(base, full).split(path.sep).join('/'));
  }
}

/** Relative paths of files bundled with a skill (excluding `SKILL.md`), capped at 200. */
export function listSkillResources(skill: SkillMeta): string[] {
  const root = skillRootDir(skill);
  if (!root) return [];
  const out: string[] = [];
  walk(root, root, out);
  return out.filter((p) => p !== 'SKILL.md').sort();
}

export type ResourceReadResult =
  | { ok: true; content: string; truncated: boolean }
  | { ok: false; error: string };

/**
 * Read a text file bundled with a skill. Paths are confined to the skill
 * directory (including through symlinks) and size-capped.
 *
 * @param skill Skill that owns the resource
 * @param relativePath Path relative to the skill directory
 */
export function readSkillResource(skill: SkillMeta, relativePath: string): ResourceReadResult {
  const root = skillRootDir(skill);
  if (!root) return { ok: false, error: `Skill "${skill.name}" has no bundled resources.` };

  let target = path.resolve(root, relativePath);
  if (!fs.existsSync(target)) {
    const normalized = relativePath.replace(/^[/\\]+/, '').split(path.sep).join('/');
    const all = listSkillResources(skill);
    const matches = all.filter((p) => p === normalized || p.endsWith(`/${normalized}`) || path.basename(p) === normalized);
    if (matches.length > 1) return { ok: false, error: `Ambiguous resource: ${relativePath}. Use one of: ${matches.join(', ')}` };
    if (matches[0]) {
      target = path.resolve(root, matches[0]);
    }
  }

  let realRoot: string;
  let realTarget: string;
  try {
    realRoot = fs.realpathSync(root);
    realTarget = fs.realpathSync(target);
  } catch {
    return { ok: false, error: `Resource not found: ${relativePath}` };
  }

  const rel = path.relative(realRoot, realTarget);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    return { ok: false, error: 'Resource path must stay inside the skill directory.' };
  }
  if (!fs.statSync(realTarget).isFile()) {
    return { ok: false, error: `Not a file: ${relativePath}` };
  }

  const size = fs.statSync(realTarget).size;
  const buffer = Buffer.alloc(Math.min(size, MAX_RESOURCE_BYTES));
  const descriptor = fs.openSync(realTarget, 'r');
  try { fs.readSync(descriptor, buffer, 0, buffer.length, 0); }
  finally { fs.closeSync(descriptor); }
  if (buffer.subarray(0, 8000).includes(0)) {
    return { ok: false, error: 'Binary resources cannot be read; use run_skill_script to process them.' };
  }
  const truncated = size > MAX_RESOURCE_BYTES;
  const content = buffer.subarray(0, MAX_RESOURCE_BYTES).toString('utf-8');
  protectSkillFile(realTarget, content);
  return { ok: true, content, truncated };
}


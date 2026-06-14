import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { z } from 'zod';

export type ArtifactPurpose = 'final' | 'preview';
export interface SkillArtifact {
  path: string;
  bytes: number;
  mime: string;
  purpose: ArtifactPurpose;
}

const MIME: Record<string, string> = {
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml',
  '.webp': 'image/webp', '.pdf': 'application/pdf', '.html': 'text/html', '.md': 'text/markdown', '.txt': 'text/plain',
  '.json': 'application/json', '.csv': 'text/csv',
  '.docx': 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  '.xlsx': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const MANIFEST = 'artifacts.json';
const MAX_ARTIFACTS = 200;
const artifactSchema = z.object({
  path: z.string(), bytes: z.number().nonnegative(), mime: z.string(), purpose: z.enum(['final', 'preview']),
});
const manifestSchema = z.object({ version: z.literal(1), artifacts: z.array(artifactSchema).max(MAX_ARTIFACTS) });

/** Only ordinary files below the expected root are eligible; symlinked output is never followed. */
function safeFile(root: string, candidate: string): boolean {
  const relative = path.relative(root, candidate);
  if (!relative || relative.startsWith('..') || path.isAbsolute(relative)) return false;
  let current = root;
  for (const part of relative.split(path.sep)) {
    current = path.join(current, part);
    if (fs.lstatSync(current).isSymbolicLink()) return false;
  }
  return fs.statSync(candidate).isFile();
}

export function collectSkillArtifacts(dir: string, workspaceRoot: string, purpose: ArtifactPurpose): SkillArtifact[] {
  const artifacts: SkillArtifact[] = [];
  const walk = (current: string, depth: number): void => {
    if (depth > 8 || !fs.existsSync(current) || fs.lstatSync(current).isSymbolicLink()) return;
    for (const entry of fs.readdirSync(current, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      if (artifacts.length >= MAX_ARTIFACTS) return;
      if (entry.name.startsWith('.') || entry.name === MANIFEST || entry.isSymbolicLink()) continue;
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full, depth + 1);
      else if (entry.isFile() && safeFile(workspaceRoot, full)) artifacts.push({
        path: path.relative(workspaceRoot, full).split(path.sep).join('/'),
        bytes: fs.statSync(full).size, mime: MIME[path.extname(full).toLowerCase()] ?? 'application/octet-stream', purpose,
      });
    }
  };
  walk(dir, 0);
  return artifacts;
}

/** Publish only completed runs; failed scripts never advertise partial files as deliverables. */
export function saveArtifactManifest(dir: string, artifacts: SkillArtifact[]): void {
  const temporary = path.join(dir, `.artifacts-${randomUUID()}.tmp`);
  try {
    fs.writeFileSync(temporary, JSON.stringify({ version: 1, artifacts }));
    fs.renameSync(temporary, path.join(dir, MANIFEST));
  } finally {
    fs.rmSync(temporary, { force: true });
  }
}

/** Shared discovery for conventional outputs and successfully published VM skill runs. */
export function listWorkspaceArtifacts(workspaceRoot: string): SkillArtifact[] {
  if (!fs.existsSync(workspaceRoot)) return [];
  const root = fs.realpathSync(workspaceRoot);
  const found = new Map(collectSkillArtifacts(path.join(root, 'outputs'), root, 'final').map(a => [a.path, a]));
  const runs = path.join(root, '.flexcrew', 'skill-runs');
  // Check each ancestor; a symlinked runtime directory must not expose unrelated files.
  if (!fs.existsSync(runs) || fs.lstatSync(path.join(root, '.flexcrew')).isSymbolicLink() || fs.lstatSync(runs).isSymbolicLink()) return [...found.values()];
  for (const entry of fs.readdirSync(runs, { withFileTypes: true }).slice(-200)) {
    if (!entry.isDirectory() || entry.isSymbolicLink()) continue;
    const dir = path.join(runs, entry.name);
    try {
      const file = path.join(dir, MANIFEST);
      if (!safeFile(root, file) || fs.statSync(file).size > 256 * 1024) continue;
      const parsed = manifestSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8')));
      for (const item of parsed.artifacts) {
        const candidate = path.resolve(root, item.path);
        const relative = path.relative(dir, candidate);
        if (relative.startsWith('..') || path.isAbsolute(relative) || !safeFile(root, candidate)) continue;
        found.set(item.path, { ...item, bytes: fs.statSync(candidate).size });
      }
    } catch { /* An incomplete/invalid run must not hide other successfully generated files. */ }
  }
  return [...found.values()];
}

/**
 * Persistent store for Cowork project metadata and per-project workspaces.
 */
import * as fs from 'fs';
import * as path from 'path';
import { getProjectStoreDir } from '../../paths/flexcrewPaths.js';
import { CoworkProject } from '../../types/cowork.js';
import { readJsonFile, writeJsonFile } from '../workspace/jsonFileStore.js';

export type { CoworkProject } from '../../types/cowork.js';
export {
  coworkSessionName,
  isCoworkSessionName,
  projectIdFromCoworkSession,
} from '../../types/cowork.js';

function coworkRoot(projectRoot: string): string {
  return path.join(getProjectStoreDir(projectRoot), 'cowork');
}

/**
 * List all Cowork projects for a workspace root.
 *
 * @param projectRoot Project root directory
 * @returns Cowork project entries
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function listCoworkProjects(projectRoot: string): CoworkProject[] {
  const index = path.join(coworkRoot(projectRoot), 'projects.json');
  return readJsonFile<CoworkProject[]>(index, []);
}

/**
 * Resolve the on-disk directory for a Cowork project.
 *
 * @param projectRoot Project root directory
 * @param projectId Cowork project identifier
 * @returns Absolute path to the project folder
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function getCoworkProjectDir(projectRoot: string, projectId: string): string {
  return path.join(coworkRoot(projectRoot), projectId);
}

/**
 * Create or update a Cowork project and optional INSTRUCTIONS.md.
 *
 * @param projectRoot Project root directory
 * @param project Cowork project metadata
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export function saveCoworkProject(projectRoot: string, project: CoworkProject): void {
  const root = coworkRoot(projectRoot);
  if (!fs.existsSync(root)) fs.mkdirSync(root, { recursive: true });
  const projDir = getCoworkProjectDir(projectRoot, project.id);
  if (!fs.existsSync(projDir)) fs.mkdirSync(projDir, { recursive: true });

  const now = new Date().toISOString();
  const normalized: CoworkProject = {
    ...project,
    updatedAt: project.updatedAt || now,
    createdAt: project.createdAt || now,
  };

  const all = listCoworkProjects(projectRoot).filter((p) => p.id !== project.id);
  all.push(normalized);
  writeJsonFile(path.join(root, 'projects.json'), all);

  if (normalized.instructions) {
    fs.writeFileSync(path.join(projDir, 'INSTRUCTIONS.md'), normalized.instructions);
  }
}

/**
 * Delete a Cowork project and its metadata directory.
 */
export function deleteCoworkProject(projectRoot: string, projectId: string): boolean {
  const all = listCoworkProjects(projectRoot);
  const next = all.filter((p) => p.id !== projectId);
  if (next.length === all.length) return false;

  const root = coworkRoot(projectRoot);
  writeJsonFile(path.join(root, 'projects.json'), next);

  const projDir = getCoworkProjectDir(projectRoot, projectId);
  if (fs.existsSync(projDir)) {
    fs.rmSync(projDir, { recursive: true, force: true });
  }
  return true;
}

export type { CoworkProjectSort } from '../../utils/coworkProjects.js';
export { sortCoworkProjects } from '../../utils/coworkProjects.js';

export interface WorkspaceFileEntry {
  name: string;
  path: string;
  type: string;
  isDirectory: boolean;
}

function fileType(name: string, isDirectory: boolean): string {
  if (isDirectory) return 'folder';
  const ext = path.extname(name).slice(1).toLowerCase();
  return ext || 'file';
}

/**
 * List files in a workspace folder (shallow + one level of subdirs).
 */
export function listWorkspaceFiles(
  workspaceDir: string,
  maxEntries = 80
): WorkspaceFileEntry[] {
  const resolved = path.resolve(workspaceDir);
  if (!fs.existsSync(resolved)) return [];

  const out: WorkspaceFileEntry[] = [];
  const skip = new Set(['node_modules', '.git', '.flexcrew', '.agentbuild', 'dist', 'out']);

  const addEntry = (name: string, rel: string, isDirectory: boolean) => {
    if (out.length >= maxEntries) return;
    out.push({
      name: isDirectory ? `${name}/` : name,
      path: rel,
      type: fileType(name, isDirectory),
      isDirectory,
    });
  };

  try {
    for (const entry of fs.readdirSync(resolved, { withFileTypes: true })) {
      if (entry.name.startsWith('.')) continue;
      if (skip.has(entry.name)) continue;
      const rel = entry.name;
      addEntry(entry.name, rel, entry.isDirectory());
      if (entry.isDirectory() && out.length < maxEntries) {
        const sub = path.join(resolved, entry.name);
        try {
          for (const child of fs.readdirSync(sub, { withFileTypes: true })) {
            if (child.name.startsWith('.')) continue;
            addEntry(child.name, path.join(rel, child.name), child.isDirectory());
            if (out.length >= maxEntries) break;
          }
        } catch {
          // skip unreadable subdir
        }
      }
    }
  } catch {
    return [];
  }

  return out;
}

/**
 * List immediate children of a folder within a workspace root.
 */
export function listFolderContents(
  workspaceDir: string,
  relativePath = '',
  maxEntries = 100
): WorkspaceFileEntry[] {
  const root = path.resolve(workspaceDir);
  const resolved = relativePath ? path.resolve(root, relativePath) : root;
  if (resolved !== root && !resolved.startsWith(root + path.sep)) return [];
  if (!fs.existsSync(resolved)) return [];
  // A symlink inside the folder must not lead out of it: compare the real paths.
  try {
    const real = fs.realpathSync(resolved);
    const realRoot = fs.realpathSync(root);
    if (real !== realRoot && !real.startsWith(realRoot + path.sep)) return [];
  } catch {
    return [];
  }

  const out: WorkspaceFileEntry[] = [];
  const skip = new Set(['node_modules', '.git', '.flexcrew', '.agentbuild', 'dist', 'out']);

  try {
    for (const entry of fs.readdirSync(resolved, { withFileTypes: true })) {
      if (out.length >= maxEntries) break;
      if (entry.name.startsWith('.')) continue;
      if (skip.has(entry.name)) continue;
      const rel = relativePath ? path.join(relativePath, entry.name) : entry.name;
      out.push({
        name: entry.isDirectory() ? `${entry.name}/` : entry.name,
        path: rel,
        type: fileType(entry.name, entry.isDirectory()),
        isDirectory: entry.isDirectory(),
      });
    }
  } catch {
    return [];
  }

  return out.sort((a, b) => {
    if (a.isDirectory !== b.isDirectory) return a.isDirectory ? -1 : 1;
    return a.name.localeCompare(b.name);
  });
}

function lastProjectPath(projectRoot: string): string {
  return path.join(coworkRoot(projectRoot), 'last_project.txt');
}

/**
 * Persist the last selected Cowork project for desktop restore.
 */
export function setLastCoworkProjectId(projectRoot: string, projectId: string): void {
  const root = coworkRoot(projectRoot);
  if (!fs.existsSync(root)) fs.mkdirSync(root, { recursive: true });
  fs.writeFileSync(lastProjectPath(projectRoot), projectId, 'utf-8');
}

/**
 * Read the last selected Cowork project id, if any.
 */
export function getLastCoworkProjectId(projectRoot: string): string | null {
  const file = lastProjectPath(projectRoot);
  if (!fs.existsSync(file)) return null;
  try {
    const id = fs.readFileSync(file, 'utf-8').trim();
    return id || null;
  } catch {
    return null;
  }
}

/**
 * Build the system-prompt appendix for a Cowork project (instructions file + metadata).
 */
export function buildCoworkProjectSystemPrompt(
  projectRoot: string,
  project: CoworkProject
): string {
  const parts = [`Cowork project: ${project.name} (id: ${project.id})`];
  parts.push(
    `Cowork workspace folder: ${projectRoot}\n` +
      'All file tools and shell commands (`sandboxed_run`) use this single directory. ' +
      'Deliverables go under `<workspace>/outputs/`.'
  );
  const dir = getCoworkProjectDir(projectRoot, project.id);
  const instructionsPath = path.join(dir, 'INSTRUCTIONS.md');
  if (fs.existsSync(instructionsPath)) {
    parts.push(`Project instructions:\n${fs.readFileSync(instructionsPath, 'utf-8')}`);
  } else if (project.instructions) {
    parts.push(`Project instructions:\n${project.instructions}`);
  }
  return parts.join('\n\n');
}
/**
 * Persistent store for Cowork project metadata and per-project workspaces.
 */
import * as fs from 'fs';
import * as path from 'path';
import { getProjectStoreDir } from '../paths/agentbuildPaths.js';
import { CoworkProject } from '../types/cowork.js';

export type { CoworkProject } from '../types/cowork.js';
export {
  coworkSessionName,
  isCoworkSessionName,
  projectIdFromCoworkSession,
} from '../types/cowork.js';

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
  if (!fs.existsSync(index)) return [];
  try {
    return JSON.parse(fs.readFileSync(index, 'utf-8'));
  } catch {
    return [];
  }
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

  const all = listCoworkProjects(projectRoot).filter((p) => p.id !== project.id);
  all.push(project);
  fs.writeFileSync(path.join(root, 'projects.json'), JSON.stringify(all, null, 2));

  if (project.instructions) {
    fs.writeFileSync(path.join(projDir, 'INSTRUCTIONS.md'), project.instructions);
  }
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
    `Workspace anchor (project root): ${projectRoot}\n` +
      'Shell commands (`sandboxed_run`) use this directory as cwd. ' +
      'Deliverables go under `<project-root>/outputs/`.'
  );
  const connected = project.connectedDirs ?? [];
  if (connected.length > 0) {
    parts.push(
      'Connected folders (file read/write scope — use absolute paths in tools):\n' +
        connected.map((d) => `- ${d}`).join('\n')
    );
  }
  const dir = getCoworkProjectDir(projectRoot, project.id);
  const instructionsPath = path.join(dir, 'INSTRUCTIONS.md');
  if (fs.existsSync(instructionsPath)) {
    parts.push(`Project instructions:\n${fs.readFileSync(instructionsPath, 'utf-8')}`);
  } else if (project.instructions) {
    parts.push(`Project instructions:\n${project.instructions}`);
  }
  return parts.join('\n\n');
}
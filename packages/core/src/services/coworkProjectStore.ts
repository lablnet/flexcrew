/**
 * Persistent store for Cowork project metadata and per-project workspaces.
 */
import * as fs from 'fs';
import * as path from 'path';
import { getProjectStoreDir } from '../paths/agentbuildPaths.js';

/**
 * Cowork project metadata stored in the project index.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface CoworkProject {
  id: string;
  name: string;
  instructions?: string;
  createdAt: string;
}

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
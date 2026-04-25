/** How a Cowork project was created. */
export type CoworkProjectSource = 'scratch' | 'import' | 'existing';

/**
 * Cowork project metadata stored in the project index.
 *
 * @since 0.1.0
 * @author Muhammad Umer Farooq<umer@lablnet.com>
 */
export interface CoworkProject {
  id: string;
  name: string;
  description?: string;
  instructions?: string;
  /** Workspace folder for this project (absolute path). */
  workDir?: string;
  source?: CoworkProjectSource;
  pinned?: boolean;
  createdAt: string;
  updatedAt?: string;
}

/** Session file name for a Cowork project (one conversation per project). */
export function coworkSessionName(projectId: string): string {
  return `cowork-${projectId}`;
}

export function isCoworkSessionName(name: string): boolean {
  return name.startsWith('cowork-');
}

export function projectIdFromCoworkSession(name: string): string | null {
  if (!isCoworkSessionName(name)) return null;
  return name.slice('cowork-'.length) || null;
}
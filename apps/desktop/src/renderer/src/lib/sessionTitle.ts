import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import { projectIdFromCoworkSession } from '@flexcrew/core/types/cowork.js';

/** Default (generated) display title: the project name for project chats, else the tidied file name. */
export function sessionTitle(name: string, coworkProjects: CoworkProject[]): string {
  const projectId = projectIdFromCoworkSession(name);
  if (projectId) {
    const project = coworkProjects.find((p) => p.id === projectId);
    if (project) return project.name;
  }
  return name.replace(/-/g, ' ').replace(/_/g, ' ');
}

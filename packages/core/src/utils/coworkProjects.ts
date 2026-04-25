import type { CoworkProject } from '../types/cowork.js';

export type CoworkProjectSort = 'updated' | 'name' | 'created';

/**
 * Sort Cowork projects: pinned first, then by chosen field.
 */
export function sortCoworkProjects(
  projects: CoworkProject[],
  sortBy: CoworkProjectSort = 'updated'
): CoworkProject[] {
  const field = (p: CoworkProject): string => {
    if (sortBy === 'name') return p.name.toLowerCase();
    if (sortBy === 'created') return p.createdAt;
    return p.updatedAt || p.createdAt;
  };

  return [...projects].sort((a, b) => {
    if (a.pinned && !b.pinned) return -1;
    if (!a.pinned && b.pinned) return 1;
    return field(b).localeCompare(field(a));
  });
}
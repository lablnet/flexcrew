type NavItem = { name: string };
type NavGroup = { items: readonly NavItem[] };

/**
 * Keeps nav groups that have at least one item whose name contains `search` (case-insensitive),
 * trimming each group to its matching items. A blank search returns every group unchanged.
 * Item and group types are preserved so callers keep their ids, icons and titles.
 */
export function filterNavGroups<G extends NavGroup>(
  groups: readonly G[],
  search: string,
): Array<Omit<G, 'items'> & { items: Array<G['items'][number]> }> {
  const query = search.trim().toLowerCase();
  return groups
    .map(group => ({ ...group, items: group.items.filter(item => item.name.toLowerCase().includes(query)) }))
    .filter(group => group.items.length > 0);
}

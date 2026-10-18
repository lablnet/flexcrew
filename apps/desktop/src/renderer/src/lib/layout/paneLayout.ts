/**
 * The layout of the dock beside a chat: a tree of splits and tab groups. This model is the source
 * of truth. It is pure (open, close, move, resize, serialise) and is mapped to and from the
 * `dockview` library's saved layout, so the library only draws it and reports what the user did.
 */

export const PANE_IDS = ['changes', 'timeline', 'terminal', 'files', 'browser', 'plan', 'chat', 'tasks', 'tests', 'subagent', 'project', 'explorer', 'context', 'schedule', 'sidechat', 'deliverables'] as const;
export type PaneId = typeof PANE_IDS[number];

export const PANE_TITLES: Record<PaneId, string> = { changes: 'Changes', timeline: 'Timeline', terminal: 'Terminal', files: 'Editor', browser: 'Browser', plan: 'Plan', chat: 'Chat', tasks: 'Tasks', tests: 'Tests', subagent: 'Specialists', project: 'Project', explorer: 'Files', context: 'Context', schedule: 'Schedule', sidechat: 'Side chat', deliverables: 'Deliverables' };

export interface PaneGroup {
  kind: 'group';
  id: string;
  panes: PaneId[];
  active: PaneId;
}

export interface PaneSplit {
  kind: 'split';
  /** `row`: children side by side. `column`: children stacked. */
  direction: 'row' | 'column';
  children: LayoutNode[];
  /** Share of each child, in the same order; they add up to 1. */
  sizes: number[];
}

export type LayoutNode = PaneGroup | PaneSplit;

export interface PaneLayout {
  root: LayoutNode | null;
}

export const EMPTY_LAYOUT: PaneLayout = { root: null };
export const LAYOUT_LIMITS = { depth: 6, json: 20_000 } as const;

export type DropEdge = 'within' | 'left' | 'right' | 'above' | 'below';

const isPane = (value: unknown): value is PaneId => typeof value === 'string' && (PANE_IDS as readonly string[]).includes(value);

/** Every pane in the layout, in reading order. */
export function openPanes(layout: PaneLayout): PaneId[] {
  const walk = (node: LayoutNode | null): PaneId[] => (!node ? [] : node.kind === 'group' ? node.panes : node.children.flatMap(walk));
  return walk(layout.root);
}

export function isPaneOpen(layout: PaneLayout, pane: PaneId): boolean {
  return openPanes(layout).includes(pane);
}

function groups(node: LayoutNode | null): PaneGroup[] {
  return !node ? [] : node.kind === 'group' ? [node] : node.children.flatMap(groups);
}

function nextGroupId(layout: PaneLayout): string {
  const taken = new Set(groups(layout.root).map(group => group.id));
  let index = 1;
  while (taken.has(`g${index}`)) index++;
  return `g${index}`;
}

const equalSizes = (count: number): number[] => Array.from({ length: count }, () => 1 / count);

/** Remove empty groups, unwrap single-child splits, merge nested splits of the same direction, and make sizes add up to 1. */
function tidy(node: LayoutNode | null): LayoutNode | null {
  if (!node) return null;
  if (node.kind === 'group') {
    if (node.panes.length === 0) return null;
    return { ...node, active: node.panes.includes(node.active) ? node.active : node.panes[0]! };
  }
  const children: LayoutNode[] = [];
  const sizes: number[] = [];
  node.children.forEach((child, index) => {
    const clean = tidy(child);
    if (!clean) return;
    const share = Number.isFinite(node.sizes[index]) && node.sizes[index]! > 0 ? node.sizes[index]! : 1 / node.children.length;
    if (clean.kind === 'split' && clean.direction === node.direction) {
      clean.children.forEach((grandchild, at) => { children.push(grandchild); sizes.push(share * clean.sizes[at]!); });
    } else {
      children.push(clean);
      sizes.push(share);
    }
  });
  if (children.length === 0) return null;
  if (children.length === 1) return children[0]!;
  const total = sizes.reduce((sum, size) => sum + size, 0);
  return { kind: 'split', direction: node.direction, children, sizes: sizes.map(size => size / total) };
}

function mapGroups(node: LayoutNode | null, change: (group: PaneGroup) => LayoutNode): LayoutNode | null {
  if (!node) return null;
  if (node.kind === 'group') return change(node);
  return { ...node, children: node.children.map(child => mapGroups(child, change)!) };
}

/** Close a pane. Closing the last pane of a group removes the group. */
export function closePane(layout: PaneLayout, pane: PaneId): PaneLayout {
  return { root: tidy(mapGroups(layout.root, group => ({ ...group, panes: group.panes.filter(entry => entry !== pane) }))) };
}

/** Show a pane: bring it to the front when it is open, otherwise add it as a tab of the first group. */
export function openPane(layout: PaneLayout, pane: PaneId): PaneLayout {
  if (isPaneOpen(layout, pane)) return activatePane(layout, pane);
  const first = groups(layout.root)[0];
  if (!first) return { root: { kind: 'group', id: 'g1', panes: [pane], active: pane } };
  return { root: mapGroups(layout.root, group => (group.id === first.id ? { ...group, panes: [...group.panes, pane], active: pane } : group)) };
}

export function activatePane(layout: PaneLayout, pane: PaneId): PaneLayout {
  return { root: mapGroups(layout.root, group => (group.panes.includes(pane) ? { ...group, active: pane } : group)) };
}

/**
 * Move a pane into another group (`within`) or beside it. Dropping a group's only pane beside
 * its own group changes nothing.
 */
export function movePane(layout: PaneLayout, pane: PaneId, targetGroupId: string, edge: DropEdge): PaneLayout {
  if (!isPaneOpen(layout, pane)) return layout;
  const target = groups(layout.root).find(group => group.id === targetGroupId);
  if (!target) return layout;
  if (target.panes.length === 1 && target.panes[0] === pane) return layout;
  if (edge === 'within') {
    if (target.panes.includes(pane)) return activatePane(layout, pane);
    const without = closePane(layout, pane);
    return { root: tidy(mapGroups(without.root, group => (group.id === targetGroupId ? { ...group, panes: [...group.panes, pane], active: pane } : group))) };
  }
  const without = closePane(layout, pane);
  const fresh: PaneGroup = { kind: 'group', id: nextGroupId(without), panes: [pane], active: pane };
  const direction = edge === 'left' || edge === 'right' ? 'row' : 'column';
  const before = edge === 'left' || edge === 'above';
  const split = (group: PaneGroup): LayoutNode => (group.id !== targetGroupId ? group
    : { kind: 'split', direction, children: before ? [fresh, group] : [group, fresh], sizes: [0.5, 0.5] });
  return { root: tidy(mapGroups(without.root, split)) };
}

/** Set the shares of a split's children. `path` is the list of child indexes from the root to the split. */
export function resizeSplit(layout: PaneLayout, path: readonly number[], sizes: readonly number[]): PaneLayout {
  const apply = (node: LayoutNode | null, rest: readonly number[]): LayoutNode | null => {
    if (!node || node.kind !== 'split') return node;
    if (rest.length === 0) {
      if (sizes.length !== node.children.length || sizes.some(size => !Number.isFinite(size) || size <= 0)) return node;
      const total = sizes.reduce((sum, size) => sum + size, 0);
      return { ...node, sizes: sizes.map(size => size / total) };
    }
    return { ...node, children: node.children.map((child, index) => (index === rest[0] ? apply(child, rest.slice(1))! : child)) };
  };
  return { root: apply(layout.root, path) };
}

/** Validate a saved layout. Unknown panes and duplicates are dropped; anything malformed gives an empty dock. */
export function parseLayout(value: unknown): PaneLayout {
  const seenPanes = new Set<PaneId>();
  const seenGroups = new Set<string>();
  const read = (raw: unknown, depth: number): LayoutNode | null => {
    if (!raw || typeof raw !== 'object' || depth > LAYOUT_LIMITS.depth) return null;
    const node = raw as Record<string, unknown>;
    if (node.kind === 'group') {
      const panes = (Array.isArray(node.panes) ? node.panes : []).filter(isPane).filter(pane => !seenPanes.has(pane) && !!seenPanes.add(pane));
      let id = typeof node.id === 'string' && /^[A-Za-z0-9_-]{1,40}$/.test(node.id) ? node.id : 'g';
      while (seenGroups.has(id)) id = `${id}x`;
      seenGroups.add(id);
      return { kind: 'group', id, panes, active: isPane(node.active) ? node.active : panes[0]! };
    }
    if (node.kind === 'split' && Array.isArray(node.children)) {
      const children = node.children.map(child => read(child, depth + 1));
      const sizes = Array.isArray(node.sizes) && node.sizes.length === children.length ? node.sizes.map(size => (typeof size === 'number' ? size : 0)) : equalSizes(children.length);
      const kept = children.map((child, index) => ({ child, size: sizes[index]! })).filter(entry => entry.child);
      return { kind: 'split', direction: node.direction === 'column' ? 'column' : 'row', children: kept.map(entry => entry.child!), sizes: kept.map(entry => entry.size) };
    }
    return null;
  };
  const root = value && typeof value === 'object' ? (value as { root?: unknown }).root : null;
  return { root: tidy(read(root, 0)) };
}

export function serializeLayout(layout: PaneLayout): string {
  return JSON.stringify(layout);
}

export function deserializeLayout(text: string | null | undefined): PaneLayout {
  if (!text || text.length > LAYOUT_LIMITS.json) return EMPTY_LAYOUT;
  try {
    return parseLayout(JSON.parse(text));
  } catch {
    return EMPTY_LAYOUT;
  }
}

// ---- Mapping to and from dockview's saved layout ------------------------------------------------

interface DockLeaf { type: 'leaf'; data: { views: string[]; activeView?: string; id: string }; size?: number }
interface DockBranch { type: 'branch'; data: DockNode[]; size?: number }
type DockNode = DockLeaf | DockBranch;

/** The part of dockview's `toJSON()` / `fromJSON()` shape this app uses. */
export interface DockviewLayout {
  grid: { root: DockNode; width: number; height: number; orientation: 'HORIZONTAL' | 'VERTICAL' };
  panels: Record<string, { id: string; contentComponent: string; title: string }>;
  activeGroup?: string;
}

/**
 * The dockview layout for a model. dockview's root is always a branch whose orientation is the
 * grid's, and each level below alternates, so a root group or a root split of the other
 * direction is wrapped in a one-child branch.
 */
export function toDockviewLayout(layout: PaneLayout, width: number, height: number): DockviewLayout | null {
  const root = layout.root;
  if (!root) return null;
  const orientation = root.kind === 'split' && root.direction === 'column' ? 'VERTICAL' : 'HORIZONTAL';
  const extent = (direction: 'row' | 'column') => (direction === 'row' ? width : height);
  const build = (node: LayoutNode, size: number): DockNode => {
    if (node.kind === 'group') return { type: 'leaf', size, data: { views: [...node.panes], activeView: node.active, id: node.id } };
    // After `tidy` a nested split always has the other direction, which is what dockview expects level by level.
    const along = extent(node.direction);
    return { type: 'branch', size, data: node.children.map((child, index) => build(child, Math.round(node.sizes[index]! * along))) };
  };
  const rootDirection = orientation === 'HORIZONTAL' ? 'row' : 'column';
  const across = extent(rootDirection === 'row' ? 'column' : 'row');
  const top: DockNode = root.kind === 'split'
    ? { ...(build(root, across) as DockBranch), size: across }
    : { type: 'branch', size: across, data: [build(root, extent(rootDirection))] };
  const panels: DockviewLayout['panels'] = {};
  for (const pane of openPanes(layout)) panels[pane] = { id: pane, contentComponent: pane, title: PANE_TITLES[pane] };
  return { grid: { root: top, width, height, orientation }, panels, activeGroup: groups(root)[0]?.id };
}

/** The model for what dockview reports after the user dragged, resized or closed something. */
export function fromDockviewLayout(value: unknown): PaneLayout {
  const grid = value && typeof value === 'object' ? (value as { grid?: { root?: unknown; orientation?: unknown } }).grid : undefined;
  if (!grid?.root) return EMPTY_LAYOUT;
  const read = (raw: unknown, direction: 'row' | 'column', depth: number): unknown => {
    if (!raw || typeof raw !== 'object' || depth > LAYOUT_LIMITS.depth + 2) return null;
    const node = raw as { type?: unknown; data?: unknown; size?: unknown };
    if (node.type === 'leaf') {
      const data = (node.data ?? {}) as { views?: unknown; activeView?: unknown; id?: unknown };
      return { kind: 'group', id: data.id, panes: data.views, active: data.activeView };
    }
    if (node.type === 'branch' && Array.isArray(node.data)) {
      const sizes = node.data.map(child => (typeof (child as { size?: unknown })?.size === 'number' ? Math.max((child as { size: number }).size, 1) : 1));
      return { kind: 'split', direction, children: node.data.map(child => read(child, direction === 'row' ? 'column' : 'row', depth + 1)), sizes };
    }
    return null;
  };
  return parseLayout({ root: read(grid.root, grid.orientation === 'VERTICAL' ? 'column' : 'row', 0) });
}

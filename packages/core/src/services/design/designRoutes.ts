/**
 * Which running page matches which screen of a design. Asked once (the agent gives the address the
 * first time) and stored beside the handoff package as `routes.json`, so later checks need only the
 * screen name. Only a path on the preview is stored, never a host.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import { HANDOFF_ROOT } from './designHandoff.js';

export const ROUTES_FILE = 'routes.json';
const MAX_ROUTES = 100;

export type DesignRoutes = Record<string, string>;

/** `/path?query` of a preview address, or null when it is not one (not http(s), or no localhost). */
export function routePathOf(address: string): string | null {
  try {
    const url = new URL(address);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return `${url.pathname}${url.search}`.slice(0, 500) || '/';
  } catch {
    return null;
  }
}

export function parseRoutes(source: string): DesignRoutes {
  let parsed: unknown;
  try { parsed = JSON.parse(source); } catch { return {}; }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const routes: DesignRoutes = {};
  for (const [screen, route] of Object.entries(parsed as Record<string, unknown>).slice(0, MAX_ROUTES)) {
    if (typeof route === 'string' && route.startsWith('/') && route.length <= 500 && screen.length <= 200) routes[screen] = route;
  }
  return routes;
}

export function readRoutes(packageDir: string): DesignRoutes {
  try {
    const file = path.join(packageDir, ROUTES_FILE);
    const stat = fs.lstatSync(file);
    return stat.isFile() && stat.size < 64_000 ? parseRoutes(fs.readFileSync(file, 'utf8')) : {};
  } catch {
    return {};
  }
}

export function rememberRoute(packageDir: string, screen: string, route: string): void {
  const routes = readRoutes(packageDir);
  if (routes[screen] === route) return;
  if (!(screen in routes) && Object.keys(routes).length >= MAX_ROUTES) return;
  routes[screen] = route;
  fs.writeFileSync(path.join(packageDir, ROUTES_FILE), JSON.stringify(routes, null, 2));
}

export interface HandoffPackageRef {
  name: string;
  dir: string;
  designJson: string;
}

/** Handoff packages of a workspace that have a design, newest first. */
export function listHandoffPackages(workspaceRoot: string): HandoffPackageRef[] {
  const root = path.join(path.resolve(workspaceRoot), HANDOFF_ROOT);
  let names: string[];
  try { names = fs.readdirSync(root); } catch { return []; }
  const found: Array<HandoffPackageRef & { at: number }> = [];
  for (const name of names) {
    const dir = path.join(root, name);
    const designJson = path.join(dir, 'design.json');
    try {
      const stat = fs.lstatSync(designJson);
      if (stat.isFile() && !fs.lstatSync(dir).isSymbolicLink()) found.push({ name, dir, designJson, at: stat.mtimeMs });
    } catch { /* not a package */ }
  }
  return found.sort((a, b) => b.at - a.at).map(({ at: _at, ...ref }) => ref);
}

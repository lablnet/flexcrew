/**
 * Shared JSON persistence helpers for desktop-global stores (~/.agentbuild/desktop/).
 */
import * as fs from 'fs';
import * as path from 'path';
import { getAgentbuildHome } from '../../paths/agentbuildPaths.js';

export function desktopStorePath(filename: string): string {
  const dir = path.join(getAgentbuildHome(), 'desktop');
  fs.mkdirSync(dir, { recursive: true });
  return path.join(dir, filename);
}

export function readJsonFile<T>(filePath: string, fallback: T): T {
  if (!fs.existsSync(filePath)) return fallback;
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf-8')) as T;
  } catch {
    return fallback;
  }
}

export function writeJsonFile<T>(filePath: string, data: T): void {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2) + '\n', 'utf-8');
}

export function nowIso(): string {
  return new Date().toISOString();
}
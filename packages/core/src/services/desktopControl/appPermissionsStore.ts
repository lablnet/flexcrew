import * as path from 'node:path';
import { getFlexCrewHome } from '../../paths/flexcrewPaths.js';
import { readJsonFile, writeJsonFile } from '../workspace/jsonFileStore.js';

export interface DesktopControlPermissionsDoc {
  version: 1;
  alwaysAllowedApps: string[];
  blockedApps: string[];
}

const DEFAULT_DOC: DesktopControlPermissionsDoc = {
  version: 1,
  alwaysAllowedApps: [],
  blockedApps: [],
};

export function getDesktopControlPermissionsPath(): string {
  return path.join(getFlexCrewHome(), 'desktop-control-permissions.json');
}

export function normalizeAppIdentifier(idOrName: string): string {
  return idOrName.trim().toLowerCase().replace(/\.exe$/i, '').replace(/\.app$/i, '');
}

export function loadDesktopControlPermissions(): DesktopControlPermissionsDoc {
  const raw = readJsonFile<Partial<DesktopControlPermissionsDoc>>(
    getDesktopControlPermissionsPath(),
    DEFAULT_DOC
  );
  return {
    version: 1,
    alwaysAllowedApps: Array.isArray(raw.alwaysAllowedApps)
      ? [...new Set(raw.alwaysAllowedApps.map(normalizeAppIdentifier).filter(Boolean))]
      : [],
    blockedApps: Array.isArray(raw.blockedApps)
      ? [...new Set(raw.blockedApps.map(normalizeAppIdentifier).filter(Boolean))]
      : [],
  };
}

export function saveDesktopControlPermissions(doc: DesktopControlPermissionsDoc): void {
  writeJsonFile(getDesktopControlPermissionsPath(), {
    version: 1,
    alwaysAllowedApps: [...new Set(doc.alwaysAllowedApps.map(normalizeAppIdentifier).filter(Boolean))],
    blockedApps: [...new Set(doc.blockedApps.map(normalizeAppIdentifier).filter(Boolean))],
  });
}

export function allowDesktopAppAlways(appIdOrName: string): DesktopControlPermissionsDoc {
  const normalized = normalizeAppIdentifier(appIdOrName);
  const doc = loadDesktopControlPermissions();
  if (normalized && !doc.alwaysAllowedApps.includes(normalized)) {
    doc.alwaysAllowedApps.push(normalized);
  }
  doc.blockedApps = doc.blockedApps.filter((a) => a !== normalized);
  saveDesktopControlPermissions(doc);
  return doc;
}

export function revokeDesktopApp(appIdOrName: string): DesktopControlPermissionsDoc {
  const normalized = normalizeAppIdentifier(appIdOrName);
  const doc = loadDesktopControlPermissions();
  doc.alwaysAllowedApps = doc.alwaysAllowedApps.filter((a) => a !== normalized);
  saveDesktopControlPermissions(doc);
  return doc;
}

export function blockDesktopApp(appIdOrName: string): DesktopControlPermissionsDoc {
  const normalized = normalizeAppIdentifier(appIdOrName);
  const doc = loadDesktopControlPermissions();
  if (normalized && !doc.blockedApps.includes(normalized)) {
    doc.blockedApps.push(normalized);
  }
  doc.alwaysAllowedApps = doc.alwaysAllowedApps.filter((a) => a !== normalized);
  saveDesktopControlPermissions(doc);
  return doc;
}

export function unblockDesktopApp(appIdOrName: string): DesktopControlPermissionsDoc {
  const normalized = normalizeAppIdentifier(appIdOrName);
  const doc = loadDesktopControlPermissions();
  doc.blockedApps = doc.blockedApps.filter((a) => a !== normalized);
  saveDesktopControlPermissions(doc);
  return doc;
}

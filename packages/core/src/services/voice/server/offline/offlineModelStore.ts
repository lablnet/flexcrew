import * as fs from 'node:fs';
import * as path from 'node:path';
import { randomUUID } from 'node:crypto';
import { getFlexCrewHome } from '../../../../paths/flexcrewPaths.js';
import {
  getOfflineVoiceModelSpec,
  OFFLINE_WHISPER_MODEL_IDS,
  type OfflineVoiceModelId,
  type OfflineWhisperModelId,
  type OfflineVoiceModelSpec,
} from '../../offlineModels.js';

/**
 * On-disk layout of verified offline voice models.
 *
 * Files live at `<cache>/<repoId>/<file path>` (the layout transformers.js reads with
 * `env.localModelPath = <cache>`). A model counts as installed only when its marker names the
 * pinned revision and manifest digests AND every manifest file is present with the pinned size;
 * markers from older, unverified installs therefore read as "not installed".
 */

/** Canonical cache root where all downloaded offline ONNX voice models live. */
export function getVoiceModelsCacheDir(): string {
  return path.join(getFlexCrewHome(), 'models', 'voice');
}

export function getOfflineModelInstallDir(modelId: OfflineVoiceModelId): string {
  const spec = getOfflineVoiceModelSpec(modelId)!;
  return path.join(getVoiceModelsCacheDir(), ...spec.repoId.split('/'));
}

export function getOfflineModelMarkerPath(modelId: OfflineVoiceModelId): string {
  return path.join(getVoiceModelsCacheDir(), '.flexcrew-installed', `${modelId}.json`);
}

/** Contents of an install marker written after every file was verified. */
interface InstalledMarker {
  id: string;
  repoId: string;
  revision: string;
  files: Array<{ path: string; bytes: number; sha256: string }>;
  installedAt: string;
}

/** Pure check: does a parsed marker describe exactly this spec's pinned manifest? */
export function markerMatchesSpec(marker: unknown, spec: OfflineVoiceModelSpec): boolean {
  if (!marker || typeof marker !== 'object') return false;
  const m = marker as Partial<InstalledMarker>;
  if (m.id !== spec.id || m.repoId !== spec.repoId || m.revision !== spec.revision || !Array.isArray(m.files)) return false;
  if (m.files.length !== spec.files.length) return false;
  return spec.files.every((file) =>
    m.files!.some((entry) => entry?.path === file.path && entry.sha256 === file.sha256 && entry.bytes === file.bytes)
  );
}

/** Whether every manifest file exists under `installDir` with its pinned size (cheap: stat only). */
export function manifestFilesPresent(spec: OfflineVoiceModelSpec, installDir: string): boolean {
  return spec.files.every((file) => {
    try {
      const stat = fs.statSync(path.join(installDir, ...file.path.split('/')));
      return stat.isFile() && stat.size === file.bytes;
    } catch {
      return false;
    }
  });
}

export function isOfflineModelInstalled(modelId: OfflineVoiceModelId): boolean {
  const spec = getOfflineVoiceModelSpec(modelId);
  if (!spec) return false;
  try {
    const marker = JSON.parse(fs.readFileSync(getOfflineModelMarkerPath(modelId), 'utf8')) as unknown;
    return markerMatchesSpec(marker, spec) && manifestFilesPresent(spec, getOfflineModelInstallDir(modelId));
  } catch {
    return false;
  }
}

/** Write the install marker atomically (temp file + rename) once all files were verified. */
export function writeInstalledMarker(spec: OfflineVoiceModelSpec): void {
  const markerPath = getOfflineModelMarkerPath(spec.id);
  fs.mkdirSync(path.dirname(markerPath), { recursive: true });
  const marker: InstalledMarker = {
    id: spec.id,
    repoId: spec.repoId,
    revision: spec.revision,
    files: spec.files.map((file) => ({ path: file.path, bytes: file.bytes, sha256: file.sha256 })),
    installedAt: new Date().toISOString(),
  };
  const tmp = `${markerPath}.${randomUUID()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(marker, null, 2), 'utf8');
  try {
    fs.renameSync(tmp, markerPath);
  } catch (error) {
    fs.rmSync(tmp, { force: true });
    throw error;
  }
}

/** The chosen offline Whisper model when installed, else the most accurate one installed, else null. */
export function getInstalledWhisperModel(preferred?: OfflineWhisperModelId): OfflineWhisperModelId | null {
  if (preferred && isOfflineModelInstalled(preferred)) return preferred;
  return [...OFFLINE_WHISPER_MODEL_IDS].reverse().find((id) => isOfflineModelInstalled(id)) ?? null;
}

export function isKokoroModelInstalled(): boolean {
  return isOfflineModelInstalled('kokoro-tts');
}

/** Recursively measure bytes currently stored in a downloaded model directory. */
export function directorySizeBytes(dir: string): number {
  if (!fs.existsSync(dir)) return 0;
  let total = 0;
  try {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) total += directorySizeBytes(full);
      else if (entry.isFile()) total += fs.statSync(full).size;
    }
  } catch {
    /* ignore unreadable entries */
  }
  return total;
}

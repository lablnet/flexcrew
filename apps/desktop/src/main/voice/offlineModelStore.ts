import * as fs from 'node:fs';
import * as path from 'node:path';
import { getFlexCrewHome } from '@flexcrew/core';
import {
  getOfflineVoiceModelSpec,
  type OfflineVoiceModelId,
} from '@flexcrew/core/services/voice/offlineModels.js';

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

export function isOfflineModelInstalled(modelId: OfflineVoiceModelId): boolean {
  return (
    fs.existsSync(getOfflineModelMarkerPath(modelId)) &&
    fs.existsSync(getOfflineModelInstallDir(modelId))
  );
}

export function getInstalledWhisperModel(
  preferred?: 'whisper-tiny' | 'whisper-base'
): 'whisper-tiny' | 'whisper-base' | null {
  if (preferred && isOfflineModelInstalled(preferred)) return preferred;
  if (isOfflineModelInstalled('whisper-base')) return 'whisper-base';
  if (isOfflineModelInstalled('whisper-tiny')) return 'whisper-tiny';
  return null;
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

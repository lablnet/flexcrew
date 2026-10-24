import { useSyncExternalStore } from 'react';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';

type SnapshotState = { snapshot: SettingsSnapshot | null; error: string };
let state: SnapshotState = { snapshot: null, error: '' };
let request = 0;
const listeners = new Set<() => void>();
let unsubscribe: (() => void) | undefined;

function publish(next: SnapshotState) {
  state = next;
  listeners.forEach(listener => listener());
}

export function setSettingsSnapshot(snapshot: SettingsSnapshot): void {
  if (state.snapshot && snapshot.revision < state.snapshot.revision) return;
  publish({ snapshot, error: '' });
}

export const openOllamaDownloadGuide = () => window.agentApi.openOllamaDownload();
export const fetchSettingsSnapshot = () => window.agentApi.getSettings();

export async function refreshSettings(): Promise<SettingsSnapshot | null> {
  const token = ++request;
  try {
    const snapshot = await window.agentApi.getSettings();
    if (token === request) setSettingsSnapshot(snapshot);
    return state.snapshot ?? snapshot;
  } catch {
    if (token === request) publish({ ...state, error: 'Settings could not be loaded. Your saved configuration has been preserved.' });
    return null;
  }
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (listeners.size === 1) {
    unsubscribe = window.agentApi.onSettingsChanged(() => void refreshSettings());
    void refreshSettings();
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) { unsubscribe?.(); unsubscribe = undefined; request++; }
  };
}

/** Share one settings snapshot and change subscription across the renderer. */
export function useSettingsSnapshot() {
  return useSyncExternalStore(subscribe, () => state);
}

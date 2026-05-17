import { useSettingsSnapshot } from './useSettingsSnapshot.js';

export function useTokenUsageVisibility(): boolean {
  return useSettingsSnapshot().snapshot?.preferences.showTokenUsage ?? true;
}

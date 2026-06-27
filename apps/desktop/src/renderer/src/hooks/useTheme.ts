import { useCallback, useEffect, useSyncExternalStore } from 'react';
import { themeController } from '../lib/theme/themeController.js';
import type { CustomThemeSettings, ThemePreference } from '../lib/theme/themes.js';
import type { StoredTheme } from '../lib/theme/themeStorage.js';

export interface ThemeApi {
  preference: ThemePreference;
  custom: CustomThemeSettings;
  resolvedMode: 'dark' | 'light';
  setPreference: (preference: ThemePreference) => void;
  /** Updates the custom theme and switches to it so edits are visible live. */
  updateCustom: (patch: Partial<CustomThemeSettings>) => void;
  applyPreset: (preset: CustomThemeSettings) => void;
}

/** React binding for the theme controller. Components stay presentational. */
export function useTheme(): ThemeApi {
  const stored: StoredTheme = useSyncExternalStore(themeController.subscribe, themeController.getSnapshot);
  const seed = useSyncExternalStore(themeController.subscribe, themeController.getSeed);
  useEffect(() => themeController.watchSystem(), []);

  const setPreference = useCallback((preference: ThemePreference) => {
    themeController.update({ ...themeController.getSnapshot(), preference });
  }, []);
  const updateCustom = useCallback((patch: Partial<CustomThemeSettings>) => {
    const current = themeController.getSnapshot();
    themeController.update({ preference: 'custom', custom: { ...current.custom, ...patch } });
  }, []);
  const applyPreset = useCallback((preset: CustomThemeSettings) => {
    themeController.update({ preference: 'custom', custom: { ...preset } });
  }, []);

  return { preference: stored.preference, custom: stored.custom, resolvedMode: seed.mode, setPreference, updateCustom, applyPreset };
}

import { useCallback, useEffect, useRef, useState } from 'react';
import type { SectionId } from '../components/settings/SettingsPage.js';
import { useSettingsSnapshot, refreshSettings as refresh, setSettingsSnapshot as setSnapshot } from './useSettingsSnapshot.js';

export function useSettings() {
  const { snapshot, error } = useSettingsSnapshot();
  const [open, setOpen] = useState(false);
  const [onboarding, setOnboarding] = useState(false);
  const [initialSection, setInitialSection] = useState<SectionId | undefined>();
  const initialSetupChecked = useRef(false);
  useEffect(() => {
    if (!snapshot || initialSetupChecked.current) return;
    initialSetupChecked.current = true;
    if (snapshot.needsSetup) { setOnboarding(true); setOpen(true); }
  }, [snapshot]);
  useEffect(() => {
    return window.agentApi.onSetupRequired(() => {
      setOnboarding(true);
      setOpen(true);
      void refresh();
    });
  }, []);

  const show = useCallback((section?: SectionId) => { setOnboarding(false); setInitialSection(section); setOpen(true); void refresh(); }, [refresh]);
  return { snapshot, setSnapshot, open, setOpen, onboarding, initialSection, error, refresh, show };
}

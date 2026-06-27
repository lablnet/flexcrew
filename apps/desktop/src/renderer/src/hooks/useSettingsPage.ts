import { useCallback, useEffect, useRef, useState } from 'react';
import type { ProviderSettingsHandle } from '../components/settings/ProviderSettings.js';

/**
 * State and behaviour for the full-page Settings screen: current section (with an unsaved-changes
 * guard), nav search, save-all for providers, scroll reset on section change, and Esc to leave.
 */
export function useSettingsPage<S extends string>(initialSection: S | undefined, fallbackSection: S, onClose: () => void) {
  const [section, setSection] = useState<S>(initialSection ?? fallbackSection);
  const [search, setSearch] = useState('');
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [skillChecksBusy, setSkillChecksBusy] = useState(false);
  const [saveError, setSaveError] = useState('');
  const providers = useRef<ProviderSettingsHandle>(null);
  const scroller = useRef<HTMLDivElement>(null);

  /** An action waiting for the user to confirm discarding unsaved edits. */
  const [pendingDiscard, setPendingDiscard] = useState<{ proceed: () => void } | null>(null);

  /** Runs `proceed` now, or after confirmation when there are unsaved edits. */
  const guardUnsaved = (proceed: () => void) => { if (dirty) setPendingDiscard({ proceed }); else proceed(); };
  const leave = () => { if (!saving && !skillChecksBusy) guardUnsaved(onClose); };

  /** Switches section, asking before throwing away unsaved edits. */
  const selectSection = (next: S) => guardUnsaved(() => { setDirty(false); setSection(next); });

  const confirmDiscard = () => { const pending = pendingDiscard; setPendingDiscard(null); pending?.proceed(); };
  const cancelDiscard = () => setPendingDiscard(null);

  const saveAll = async () => {
    setSaving(true); setSaveError('');
    try {
      if (await providers.current?.saveAll()) onClose();
      else setSaveError('Save at least one provider with an enabled model to finish. Check the highlighted provider for any errors.');
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save providers. Your drafts are still available.');
    } finally { setSaving(false); }
  };

  // Each section starts at the top instead of inheriting the previous section's scroll offset.
  useEffect(() => { scroller.current?.scrollTo({ top: 0 }); }, [section]);

  // Escape leaves settings, unless something inside consumed it or a dialog is open (the dialog
  // closes itself on Escape; Settings must stay). Kept in a ref so it always sees current state.
  const leaveRef = useRef(leave);
  leaveRef.current = leave;
  const onKey = useCallback((event: KeyboardEvent) => {
    if (event.key !== 'Escape' || event.defaultPrevented) return;
    if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
    leaveRef.current();
  }, []);
  useEffect(() => {
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onKey]);

  return { section, selectSection, search, setSearch, dirty, setDirty, saving, skillChecksBusy, setSkillChecksBusy, saveError, providers, scroller, leave, saveAll, discardPromptOpen: pendingDiscard !== null, confirmDiscard, cancelDiscard };
}

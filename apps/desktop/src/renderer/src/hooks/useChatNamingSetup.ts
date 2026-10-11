import { useMemo } from 'react';
import { enabledModelChoices } from '@flexcrew/core/services/settings/chatModel.js';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { usePreferencesDraft } from './usePreferencesDraft.js';

/** First-run naming preferences use the same saved fields as General settings. */
export function useChatNamingSetup(snapshot: SettingsSnapshot, onSaved: (next: SettingsSnapshot) => void, onContinue: () => void) {
  const draft = usePreferencesDraft({ snapshot, onSaved, onDirty: () => {}, saveErrorFallback: 'Could not save chat naming preferences.' });
  const choices = useMemo(() => enabledModelChoices(snapshot), [snapshot]);
  const continueSetup = async () => { if (!draft.changed || await draft.save()) onContinue(); };
  return { ...draft, choices, continueSetup };
}

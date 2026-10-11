import { Database } from 'lucide-react';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { INDEX_LANGUAGE_NAMES } from '@flexcrew/core/services/codeIndex/catalog/languages.js';
import { usePreferencesDraft } from '../../hooks/usePreferencesDraft.js';
import { SettingsSwitch } from './ModelList.js';
import { SettingsPageHeader, SettingsCard, SettingsRow, SettingsSaveBar } from './SettingsCard.js';

/** Global preferences never query the open chat or require a project folder. */
export function CodeIndexSettings({ snapshot, disabled, onSaved, onDirty }: {
  snapshot: SettingsSnapshot; disabled?: boolean;
  onSaved: (snapshot: SettingsSnapshot) => void; onDirty: (dirty: boolean) => void;
}) {
  const draft = usePreferencesDraft({ snapshot, onSaved, onDirty, saveErrorFallback: 'Could not save code indexing settings.' });
  return <section className="space-y-5" aria-label="Code indexing">
    <SettingsPageHeader icon={Database} title="Code indexing">Help Code chats find relevant functions and types with less reading. Indexes stay on this computer and need no API key.</SettingsPageHeader>
    <SettingsCard title="Index source code" description="This setting applies across projects. Manage a project's index from Project on the right side of a Code chat.">
      <SettingsRow label="Enable code indexing" description="Turning this off stops indexing everywhere. Turning it on lets Code chats index their projects automatically; individual projects can be paused.">
        <SettingsSwitch label="Enable code indexing" checked={draft.draft.codeIndexEnabled} disabled={disabled || draft.busy} onChange={value => draft.update('codeIndexEnabled', value)} />
      </SettingsRow>
    </SettingsCard>
    <details className="text-xs leading-relaxed text-subtle"><summary className="cursor-pointer">Supported languages</summary><p>{INDEX_LANGUAGE_NAMES}. TypeScript and JavaScript include TSX and JSX. Every language is read with a real parser for it. If a build lacks one, a simpler built-in reader is used that can miss some declarations; the project pane says which, and ordinary search still covers them.</p></details>
    <SettingsSaveBar changed={draft.changed} busy={draft.busy} disabled={disabled} saved={draft.saved} error={draft.error} savedText="Code indexing settings saved." onSave={() => void draft.save()} />
  </section>;
}

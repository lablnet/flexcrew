import { Button } from '@lablnet/ui';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { useChatNamingSetup } from '../../hooks/useChatNamingSetup.js';
import { ChatNamingFields } from './ChatNamingFields.js';

export function ChatNamingSetup({ snapshot, onSaved, onContinue, disabled }: {
  snapshot: SettingsSnapshot; onSaved: (next: SettingsSnapshot) => void; onContinue: () => void; disabled?: boolean;
}) {
  const settings = useChatNamingSetup(snapshot, onSaved, onContinue);
  return <div className="space-y-5">
    <h1 className="m-0 text-2xl font-semibold text-white">Make your chats easy to find</h1>
    <fieldset disabled={disabled || settings.busy} className="rounded-2xl border border-white/10 p-0">
      <ChatNamingFields preferences={settings.draft} choices={settings.choices} onEnabled={value => settings.update('autoChatTitles', value)} onModel={value => settings.update('chatTitleModel', value)} />
    </fieldset>
    {settings.error && <p role="alert" className="text-sm text-red-300">{settings.error}</p>}
    <div className="flex justify-end"><Button variant="primary" disabled={disabled || settings.busy} onClick={() => void settings.continueSetup()}>{settings.busy ? 'Saving…' : 'Continue'}</Button></div>
  </div>;
}

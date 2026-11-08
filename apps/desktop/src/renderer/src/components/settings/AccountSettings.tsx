import { UserRound } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { InlineError } from '@flexcrew/ui';
import { useAccount } from '../../hooks/useAccount.js';
import { accountView } from '../../lib/accountView.js';
import { SettingsCard, SettingsPageHeader } from './SettingsCard.js';

/** Settings → Account: sign in through the browser. Presentational; state is `useAccount`, wording is `accountView`. */
export function AccountSettings() {
  const { state, signIn, cancel, signOut } = useAccount();
  const view = accountView(state);
  const run = { 'sign-in': signIn, cancel, 'sign-out': signOut } as const;
  return (
    <div className="space-y-6">
      <SettingsPageHeader icon={UserRound} title="Account">
        Sign in to keep your plain chats in the cloud and read them on the web. Your files, keys and other chats stay on this computer.
      </SettingsPageHeader>
      <SettingsCard
        title={view.headline}
        description={view.detail}
        action={view.action && <Button type="button" onClick={() => void run[view.action!.kind]()}>{view.action.label}</Button>}
      >
        {view.error && <div className="p-5"><InlineError message={view.error} /></div>}
      </SettingsCard>
    </div>
  );
}

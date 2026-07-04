import { Settings } from 'lucide-react';
import { InlineError, PageHeader, Skeleton } from '@flexcrew/ui';
import { AccountCard } from '../components/settings/AccountCard.js';
import { AppearanceCard } from '../components/settings/AppearanceCard.js';
import { ProviderCard } from '../components/settings/ProviderCard.js';
import { useProviderKeys } from '../hooks/useProviderKeys.js';
import { PROVIDERS } from '../lib/models.js';

export function SettingsPage({ email, onAccountDeleted }: { email: string | undefined; onAccountDeleted: () => void }) {
  const keys = useProviderKeys();
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <PageHeader title="Settings" subtitle="Bring your own model provider. Keys are encrypted on the server and never shown again." icon={Settings} />
      <div className="mx-auto w-full max-w-2xl space-y-4 px-8 pb-10">
        <AccountCard email={email} onDeleted={onAccountDeleted} />
        <AppearanceCard />
        <h2 className="m-0 pt-2 text-xs font-medium uppercase tracking-wide text-subtle-dim">Model providers</h2>
        {keys.error && <InlineError message={keys.error} />}
        {keys.loading ? <Skeleton /> : PROVIDERS.map((info) => (
          <ProviderCard
            key={info.id}
            info={info}
            saved={keys.keys.find((key) => key.provider === info.id)}
            busy={keys.busy === info.id}
            onSave={(input) => keys.save(info.id, input)}
            onRemove={() => void keys.remove(info.id)}
          />
        ))}
      </div>
    </div>
  );
}

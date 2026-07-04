import { Settings } from 'lucide-react';
import { InlineError, PageHeader, Skeleton } from '@flexcrew/ui';
import { ProviderCard } from '../components/settings/ProviderCard.js';
import { useProviderKeys } from '../hooks/useProviderKeys.js';
import { PROVIDERS } from '../lib/models.js';

export function SettingsPage() {
  const keys = useProviderKeys();
  return (
    <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
      <PageHeader title="Settings" subtitle="Bring your own model provider. Keys are encrypted on the server and never shown again." icon={Settings} />
      <div className="mx-auto w-full max-w-2xl space-y-4 px-8 pb-10">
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

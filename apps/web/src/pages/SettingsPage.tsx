import { useState } from 'react';
import { useNavigate, useOutletContext, useSearchParams } from 'react-router-dom';
import { AudioLines, Brain, Cpu, History, Paintbrush, Plug, Settings2, Sparkles, Upload, User } from 'lucide-react';
import { AppearanceSettings, InlineError, SettingsLayout, Skeleton, type SettingsNavGroup } from '@flexcrew/ui';
import type { ShellContext } from '../components/layout/AppShell.js';
import { AccountCard } from '../components/settings/AccountCard.js';
import { AgentMemorySection } from '../components/settings/AgentMemorySection.js';
import { ChatHistorySection } from '../components/settings/ChatHistorySection.js';
import { ChatImportSection } from '../components/settings/ChatImportSection.js';
import { PreferencesSection } from '../components/settings/PreferencesSection.js';
import { ProviderCard } from '../components/settings/ProviderCard.js';
import { WebConnectorsSection } from '../components/settings/WebConnectorsSection.js';
import { WebSkillsSection } from '../components/settings/WebSkillsSection.js';
import { WebVoiceSection } from '../components/settings/WebVoiceSection.js';
import { useProviderKeys } from '../hooks/useProviderKeys.js';
import { PROVIDERS } from '../lib/models.js';

type WebSettingsSection = 'appearance' | 'providers' | 'agent' | 'memory' | 'history' | 'import' | 'voice' | 'connectors' | 'skills' | 'account';

const GROUPS: readonly SettingsNavGroup<WebSettingsSection>[] = [
  {
    title: 'Personal',
    items: [
      { id: 'appearance', name: 'Appearance', icon: Paintbrush },
      { id: 'voice', name: 'Voice', icon: AudioLines },
      { id: 'memory', name: 'Agent memory', icon: Brain },
      { id: 'history', name: 'Chat history', icon: History },
      { id: 'import', name: 'Import data', icon: Upload },
      { id: 'account', name: 'Account & privacy', icon: User },
    ],
  },
  {
    title: 'Models',
    items: [
      { id: 'providers', name: 'Models & providers', icon: Cpu },
      { id: 'agent', name: 'Agent & generation', icon: Settings2 },
    ],
  },
  {
    title: 'Extensions',
    items: [
      { id: 'connectors', name: 'Connectors', icon: Plug },
      { id: 'skills', name: 'Skills', icon: Sparkles },
    ],
  },
];

const VALID_SECTIONS = new Set<string>(GROUPS.flatMap((g) => g.items.map((i) => i.id)));

/** Full desktop-parity settings screen with searchable left navigation and shared AppearanceSettings. */
export function SettingsPage({ email, onAccountDeleted }: { email: string | undefined; onAccountDeleted: () => void }) {
  const navigate = useNavigate();
  const { chatList } = useOutletContext<ShellContext>();
  const [params, setParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const keys = useProviderKeys();

  const rawSection = params.get('section') ?? 'providers';
  const section: WebSettingsSection = VALID_SECTIONS.has(rawSection) ? (rawSection as WebSettingsSection) : 'providers';

  const selectSection = (next: WebSettingsSection) => {
    setParams({ section: next }, { replace: true });
  };

  return (
    <SettingsLayout
      groups={GROUPS}
      activeId={section}
      onSelect={selectSection}
      search={search}
      onSearchChange={setSearch}
      onBack={() => navigate('/')}
    >
      {section === 'appearance' && <AppearanceSettings />}

      {section === 'providers' && (
        <div className="space-y-6">
          <div className="flex items-start gap-4">
            <div className="rounded-2xl bg-brand/10 p-3 ring-1 ring-brand/20">
              <Cpu className="h-6 w-6 text-brand-lighter" />
            </div>
            <div>
              <h2 className="m-0 text-xl font-semibold text-white">Models & providers (BYOK)</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Bring your own API keys. Keys are encrypted at rest on the server and never shown again.
              </p>
            </div>
          </div>
          {keys.error && <InlineError message={keys.error} />}
          <div className="space-y-4">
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
      )}

      {section === 'history' && (
        <ChatHistorySection onOpenChat={(id) => navigate(`/c/${id}`)} />
      )}

      {section === 'import' && (
        <ChatImportSection onImported={() => void chatList.refresh()} />
      )}

      {section === 'agent' && <PreferencesSection />}
      {section === 'memory' && <AgentMemorySection />}
      {section === 'voice' && <WebVoiceSection />}
      {section === 'connectors' && <WebConnectorsSection />}
      {section === 'skills' && <WebSkillsSection />}

      {section === 'account' && (
        <div className="space-y-6">
          <div className="flex items-start gap-4">
            <div className="rounded-2xl bg-brand/10 p-3 ring-1 ring-brand/20">
              <User className="h-6 w-6 text-brand-lighter" />
            </div>
            <div>
              <h2 className="m-0 text-xl font-semibold text-white">Account & privacy</h2>
              <p className="mt-1 text-sm text-muted-foreground">
                Manage your profile, export all your data, or permanently delete your account.
              </p>
            </div>
          </div>
          <AccountCard email={email} onDeleted={onAccountDeleted} />
        </div>
      )}
    </SettingsLayout>
  );
}

import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DataHubPage } from '../src/renderer/src/pages/DataHubPage.js';
import { useAppNavigation } from '../src/renderer/src/hooks/useAppNavigation.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';

function TransitionFixture() {
  const [mode, setMode] = useState<AgentMode>('cowork');
  const navigation = useAppNavigation({
    agentMode: mode,
    switchSession: async () => {},
    newSession: async () => {},
    sendMessage: async () => {},
    clearViewingScheduleRun: async () => {},
    setMode: async (next) => {
      await window.agentApi.setMode(next);
      setMode(next);
    },
  });
  return (
    <>
      <div hidden data-navigation data-ready={String(navigation.isDatahubPage)} />
      {navigation.isDatahubPage ? (
        <DataHubPage
          sessionName="chat-a"
          model="DataHub test"
          agentMode="datahub"
          contextUsage={{ percent: 0 } as any}
          messages={[]}
          streamText=""
          processing={false}
          status=""
          error={null}
          commands={[]}
          onSend={(text) => {
            document.documentElement.dataset.lastSent = text;
          }}
          onInterrupt={() => {}}
        />
      ) : (
        <button id="open-datahub" onClick={navigation.openDatahub}>
          Open DataHub
        </button>
      )}
    </>
  );
}
createRoot(document.getElementById('root')!).render(<TransitionFixture />);

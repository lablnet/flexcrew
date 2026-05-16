import { SchedulePage } from '../src/renderer/src/pages/SchedulePage.js';
import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { DataHubPage } from '../src/renderer/src/pages/DataHubPage.js';
import { useAppNavigation } from '../src/renderer/src/hooks/useAppNavigation.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';

function TransitionFixture() {
  const [scheduled, setScheduled] = useState(false);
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
  if (scheduled)
    return (
      <>
        <button hidden id="test-return-datahub" onClick={() => setScheduled(false)}>
          Return
        </button>
        <SchedulePage
          schedules={[]}
          projects={[]}
          projectRoot="/tmp"
          coworkWorkspaceFolder={null}
          permissionMode="ask"
          onSave={() => {}}
          onRun={async () => {}}
          onDelete={() => {}}
          onSelectSchedule={() => {}}
          onPickFolder={() => {}}
          onSetPermissionMode={() => {}}
          onCreateWithAgent={() => {}}
        />
      </>
    );
  return (
    <>
      <button hidden id="test-open-scheduled" onClick={() => setScheduled(true)}>
        Scheduled
      </button>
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

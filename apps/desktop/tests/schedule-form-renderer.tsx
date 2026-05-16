import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ScheduleDialog } from '../src/renderer/src/components/schedule/ScheduleDialog.js';
import { useScheduleController } from '../src/renderer/src/hooks/useScheduleController.js';

declare global {
  interface Window {
    scheduleTest: {
      calls: number;
      resolve?: () => void;
      reject?: (error: Error) => void;
    };
  }
}
window.scheduleTest = { calls: 0 };
// Only subscription callbacks are needed; this fixture never invokes application IPC or storage.
Object.assign(window, {
  agentApi: {
    onScheduleRun: () => () => {},
    onScheduleRunEnd: () => () => {},
  },
});

const getScheduleRuns = async () => [];

function Fixture() {
  const [open, setOpen] = useState(true);
  const controller = useScheduleController({
    schedules: [],
    coworkProjects: [],
    projectRoot: '/tmp',
    coworkWorkspaceFolder: null,
    permissionMode: 'ask',
    getScheduleRuns,
    saveSchedule: async () => {
      window.scheduleTest.calls++;
      await new Promise<void>((resolve, reject) => {
        window.scheduleTest.resolve = resolve;
        window.scheduleTest.reject = reject;
      });
    },
    deleteSchedule: async () => {},
    runSchedule: async () => {},
    viewScheduleRun: async () => ({ agentMode: 'cowork' }),
    sendMessage: async () => {},
    setMode: async () => {},
    pickCoworkFolder: async () => {},
    setPermissionMode: async () => {},
    setMainView: () => {},
  });
  return (
    <ScheduleDialog
      open={open}
      onOpenChange={setOpen}
      projects={[]}
      schedules={[]}
      projectRoot="/tmp"
      coworkWorkspaceFolder={null}
      permissionMode="ask"
      onSave={controller.save}
      onDelete={() => {}}
      onPickFolder={() => {}}
      onSetPermissionMode={() => {}}
      onCreateWithAgent={() => {}}
    />
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);

import { useState, useEffect, useCallback, useMemo } from 'react';
import type { ScheduleRun } from '@flexcrew/core/types/schedule.js';
import type { ScheduledTask } from '@flexcrew/core/types/schedule.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import type { PermissionMode } from '@flexcrew/core/types/agent.js';
import type { ScheduleInput } from '../../../shared/types/workspace.js';
import type { MainView } from '../../../shared/types/workspace.js';

interface UseScheduleControllerOptions {
  schedules?: ScheduledTask[];
  coworkProjects: CoworkProject[];
  coworkProjectId?: string;
  projectRoot: string;
  coworkWorkspaceFolder: string | null;
  permissionMode: PermissionMode;
  getScheduleRuns: (scheduleId: string) => Promise<ScheduleRun[]>;
  saveSchedule: (input: ScheduleInput) => Promise<unknown>;
  deleteSchedule: (id: string) => Promise<unknown>;
  runSchedule: (id: string) => Promise<unknown>;
  viewScheduleRun: (runId: string) => Promise<{ agentMode: string }>;
  sendMessage: (text: string, tab: 'cowork') => Promise<unknown>;
  setMode: (mode: import('@flexcrew/core/types/agent.js').AgentMode) => Promise<unknown>;
  pickCoworkFolder: () => Promise<unknown>;
  setPermissionMode: (mode: PermissionMode) => Promise<unknown>;
  setMainView: (view: MainView) => void;
}

export function useScheduleController({
  schedules,
  coworkProjects,
  coworkProjectId,
  projectRoot,
  coworkWorkspaceFolder,
  permissionMode,
  getScheduleRuns,
  saveSchedule,
  deleteSchedule,
  runSchedule,
  viewScheduleRun,
  sendMessage,
  setMode,
  pickCoworkFolder,
  setPermissionMode,
  setMainView,
}: UseScheduleControllerOptions) {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [runs, setRuns] = useState<ScheduleRun[]>([]);
  const [runsLoading, setRunsLoading] = useState(false);
  const [runningIds, setRunningIds] = useState<Set<string>>(() => new Set());

  const selected = useMemo(
    () => (selectedId ? schedules?.find((s) => s.id === selectedId) : undefined),
    [selectedId, schedules]
  );

  const refreshRuns = useCallback(
    async (scheduleId: string) => {
      setRunsLoading(true);
      try {
        setRuns(await getScheduleRuns(scheduleId));
      } finally {
        setRunsLoading(false);
      }
    },
    [getScheduleRuns]
  );

  useEffect(() => {
    if (!selectedId) {
      setRuns([]);
      return;
    }
    void refreshRuns(selectedId);
  }, [selectedId, refreshRuns]);

  useEffect(() => {
    const onStart = ({ taskId }: { taskId: string }) => {
      setRunningIds((prev) => new Set(prev).add(taskId));
      if (selectedId === taskId) void refreshRuns(taskId);
    };
    const onEnd = ({ taskId }: { taskId: string }) => {
      setRunningIds((prev) => {
        const next = new Set(prev);
        next.delete(taskId);
        return next;
      });
      if (selectedId === taskId) void refreshRuns(taskId);
    };
    const unsubStart = window.agentApi.onScheduleRun(onStart);
    const unsubEnd = window.agentApi.onScheduleRunEnd(onEnd);
    return () => {
      unsubStart();
      unsubEnd();
    };
  }, [selectedId, refreshRuns]);

  const openDialog = useCallback(() => setDialogOpen(true), []);
  const closeDialog = useCallback(() => setDialogOpen(false), []);

  const navigateToSchedule = useCallback(() => {
    setSelectedId(null);
    setDialogOpen(false);
  }, []);

  const navigateToProjects = useCallback(() => {
    setSelectedId(null);
  }, []);

  const save = useCallback(
    async (input: ScheduleInput) => {
      await saveSchedule(input);
      setDialogOpen(false);
    },
    [saveSchedule]
  );

  const run = useCallback(
    async (id: string) => {
      try {
        await runSchedule(id);
        await refreshRuns(id);
      } catch {
        // Error surfaced via agent:error and schedule detail header.
      }
    },
    [runSchedule, refreshRuns]
  );

  const viewRun = useCallback(
    async (runId: string) => {
      const s = await viewScheduleRun(runId);
      const tab: MainView =
        s.agentMode === 'build' ? 'code' : s.agentMode === 'chat' ? 'chat' : 'cowork';
      setMainView(tab);
    },
    [viewScheduleRun, setMainView]
  );

  const remove = useCallback(
    async (id: string) => {
      await deleteSchedule(id);
      if (selectedId === id) setSelectedId(null);
    },
    [deleteSchedule, selectedId]
  );

  const createWithAgent = useCallback(() => {
    const projectName =
      coworkProjects.find((p) => p.id === coworkProjectId)?.name ?? 'this project';
    setDialogOpen(false);
    setMainView('cowork');
    void setMode('cowork');
    void sendMessage(
      `Help me create a scheduled task for Cowork project "${projectName}". Ask what frequency and instruction I want, then save it.`,
      'cowork'
    );
  }, [coworkProjects, coworkProjectId, sendMessage, setMode, setMainView]);

  const formProps = useMemo(
    () => ({
      schedules: schedules ?? [],
      projects: coworkProjects,
      activeProjectId: coworkProjectId,
      projectRoot,
      coworkWorkspaceFolder,
      permissionMode,
      onDelete: remove,
      onPickFolder: pickCoworkFolder,
      onSetPermissionMode: setPermissionMode,
      onCreateWithAgent: createWithAgent,
    }),
    [
      schedules,
      coworkProjects,
      coworkProjectId,
      projectRoot,
      coworkWorkspaceFolder,
      permissionMode,
      remove,
      pickCoworkFolder,
      setPermissionMode,
      createWithAgent,
    ]
  );

  return {
    dialogOpen,
    setDialogOpen,
    selectedId,
    setSelectedId,
    selected,
    runs,
    runsLoading,
    runningIds,
    refreshRuns,
    openDialog,
    closeDialog,
    navigateToSchedule,
    navigateToProjects,
    save,
    run,
    viewRun,
    remove,
    createWithAgent,
    formProps,
  };
}

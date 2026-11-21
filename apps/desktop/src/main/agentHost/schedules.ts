import { formatAssistantContent } from './messages.js';
import { turnErrorMessage } from '@flexcrew/core/services/llm/providerErrors.js';
import type { AgentInstance } from '@flexcrew/core/types/agent_instance.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import type { DesktopAgentState } from '../../shared/types.js';
import {
  setCoworkPermissionMode,
  getCoworkWorkspaceFolder,
  getCodeWorkspaceFolder,
} from '@flexcrew/core';
import { getStorageProvider } from '@flexcrew/core/services/storage/factory.js';
import type { ScheduleRun, ScheduledTask } from '@flexcrew/core/types/schedule.js';
import { frequencyToCron } from '@flexcrew/core/utils/scheduleFrequency.js';
import type { ScheduleInput } from '../../shared/types/workspace.js';
import {
defaultSessionName
} from '@flexcrew/core/utils/sessionNames.js';
import { startScheduleRunner,stopScheduleRunner } from '../scheduleRunner.js';
import { getDesktopAppRoot } from '../desktopPaths.js';
import {
listGlobalSchedules,
saveGlobalSchedule,
deleteGlobalSchedule,
findGlobalScheduleById,
globalScheduleStoreRoot
} from '../desktopGlobalStore.js';
import * as path from 'path';

import type { DesktopSessionState,InitAgentOverrides } from './session.js';

interface ScheduleDependencies {
  session: DesktopSessionState;
  initAgent(root?: string, name?: string, mode?: AgentMode, overrides?: InitAgentOverrides): Promise<DesktopAgentState>;
  setAgentMode(mode: AgentMode): Promise<DesktopAgentState>;
  setCodeWorkspace(folder: string): Promise<DesktopAgentState>;
  setCoworkWorkspace(folder: string): Promise<DesktopAgentState>;
  pickWorkspace(title: string): Promise<string | null>;
  sendMessage(text: string): Promise<boolean>;
  readState(): DesktopAgentState;
  isProcessing(): boolean;
  pushState(): void;
  emit(channel: string, payload: unknown): void;
  /** Stop the turn of the open chat (a run that reached its time cap). */
  interrupt?(): void;
  /** Triggered-run options: own worktree, draft pull request, event triggers, time cap. */
  automation?: import('../schedules/triggeredRuns.js').TriggeredRuns;
}

export function createDesktopSchedules(deps: ScheduleDependencies) {
  const { session, initAgent, setAgentMode, setCodeWorkspace, setCoworkWorkspace,
    pickWorkspace, sendMessage, readState, isProcessing, pushState, emit } = deps;
  let viewingScheduleRun: DesktopAgentState['viewingScheduleRun'] = null;
  const activeScheduleRuns = new Set<string>();
  const liveScheduleRunSessions = new Map<string, { taskId: string; sessionName: string }>();

  interface SessionSnapshot {
    projectRoot: string;
    sessionName: string;
    agentMode: AgentMode;
    coworkProjectId?: string;
  }

  function captureSessionSnapshot(): SessionSnapshot | null {
    if (!session.config) return null;
    return {
      projectRoot: session.config.projectRoot,
      sessionName: session.config.sessionName || defaultSessionName(session.config.agentMode ?? 'cowork'),
      agentMode: session.config.agentMode ?? 'cowork',
      coworkProjectId: session.config.coworkProjectId,
    };
  }

  async function restoreSessionSnapshot(snapshot: SessionSnapshot): Promise<void> {
    await initAgent(snapshot.projectRoot, snapshot.sessionName, snapshot.agentMode, {
      coworkProjectId: snapshot.coworkProjectId,
      connectedDirs: [],
    });
  }

  async function waitForScheduleSession(sessionName: string, timeoutMs: number): Promise<void> {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      if (session.config?.sessionName === sessionName && session.boot) return;
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
    if (session.config?.sessionName !== sessionName || !session.boot) {
      throw new Error('Schedule run is still starting — try again in a moment');
    }
  }

  function findScheduleById(taskId: string): { task: ScheduledTask; storeRoot: string } | null {
    const task = findGlobalScheduleById(taskId);
    if (!task) return null;
    return { task, storeRoot: globalScheduleStoreRoot() };
  }

  function findScheduleRunById(runId: string): { run: ScheduleRun; storeRoot: string; task: ScheduledTask } | null {
    const storeRoot = globalScheduleStoreRoot();
    const provider = getStorageProvider(storeRoot);
    for (const task of listGlobalSchedules()) {
      const runs = provider.schedules.listRuns(task.id, storeRoot);
      const list = Array.isArray(runs) ? runs : [];
      const run = list.find((r) => r.id === runId);
      if (run) return { run, storeRoot, task };
    }
    return null;
  }

  async function promptWorkspaceFolder(title: string): Promise<string | null> {
    return pickWorkspace(title);
  }

  function extractLastAssistantSummary(agent: AgentInstance): string {
    const messages = agent.context.state.messages;
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i];
      if (m.getType() !== 'ai') continue;
      const text = formatAssistantContent(m.content).trim();
      if (text) return text.slice(0, 800);
    }
    return 'Completed with no assistant response.';
  }

  async function ensureScheduleWorkspace(
    task: ScheduledTask,
    options?: { promptIfMissing?: boolean }
  ): Promise<boolean> {
    let workDir = task.workDir
      ? path.resolve(task.workDir)
      : task.agentMode === 'build'
        ? getCodeWorkspaceFolder()
        : getCoworkWorkspaceFolder();

    if (!workDir && options?.promptIfMissing) {
      const picked = await promptWorkspaceFolder('Select folder for this scheduled task');
      if (!picked) return false;
      if (task.agentMode === 'build') {
        await setCodeWorkspace(picked);
        workDir = picked;
      } else {
        await setCoworkWorkspace(picked);
        workDir = getCoworkWorkspaceFolder();
      }
    }

    if (!workDir) return false;

    if (task.agentMode === 'build') {
      if (getCodeWorkspaceFolder() !== workDir) {
        await setCodeWorkspace(workDir);
      }
      return true;
    }

    if (getCoworkWorkspaceFolder() !== workDir) {
      await setCoworkWorkspace(workDir);
    }
    return !!getCoworkWorkspaceFolder();
  }

  function scheduleWorkspace(task: ScheduledTask, mode: AgentMode): string {
    return task.workDir
      ? path.resolve(task.workDir)
      : mode === 'build'
        ? getCodeWorkspaceFolder()!
        : getCoworkWorkspaceFolder()!;
  }

  function beginScheduleRunRecord(
    task: ScheduledTask,
    storeRoot: string,
    sessionName: string
  ): { runId: string; runAt: string; started: number } {
    const started = Date.now();
    const runAt = new Date().toISOString();
    const runId = `run-${Date.now()}`;
    const provider = getStorageProvider(storeRoot);

    provider.schedules.appendRun({
      id: runId,
      scheduleId: task.id,
      startedAt: runAt,
      status: 'running',
      prompt: task.prompt,
      sessionName,
    }, storeRoot);

    provider.schedules.updateScheduleRunMeta(task.id, {
      lastRunAt: runAt,
      lastRunStatus: 'running',
      lastRunSummary: 'Running…',
    }, storeRoot);
    emit('agent:schedule-run', { taskId: task.id, runId, name: task.name, status: 'running' });
    pushState();

    return { runId, runAt, started };
  }

  async function executeScheduleAgentTurn(
    task: ScheduledTask,
    storeRoot: string,
    ctx: { runId: string; runAt: string; started: number; sessionName: string },
    snapshot: SessionSnapshot | null,
    payload?: string
  ): Promise<void> {
    const { runId, runAt, started, sessionName } = ctx;
    const mode = task.agentMode === 'build' ? 'build' : 'cowork';
    const promptText = deps.automation?.prompt(task, payload) ?? `[Scheduled: ${task.name}] ${task.prompt}`;
    const workspace = scheduleWorkspace(task, mode);
    // A triggered run is stopped at its time cap; a plain schedule has none.
    const capMs = deps.automation?.capMs(task) ?? null;
    let timedOut = false;
    let overBudget = false;
    let stopWatchingSpend: () => void = () => undefined;
    const capTimer = capMs ? setTimeout(() => { timedOut = true; deps.interrupt?.(); }, capMs) : undefined;

    try {
      if (task.permissionMode) {
        session.config!.permissionMode = task.permissionMode;
        setCoworkPermissionMode(task.permissionMode);
      }

      await initAgent(workspace, sessionName, mode, {
        coworkProjectId: task.coworkProjectId,
        connectedDirs: [],
      });

      // The fresh chat moves into its own worktree before anything is sent.
      await deps.automation?.prepareChat(task);
      // An unattended run has its own spending cap: at the cap it is stopped, not left waiting for Resume.
      stopWatchingSpend = deps.automation?.watchSpend(task, sessionName, () => { overBudget = true; deps.interrupt?.(); }) ?? stopWatchingSpend;
      // The run's permission mode is the one fixed by the schedule. It is set on the run's own
      // chat after it is (re)opened, because opening a chat starts from the mode in Settings.
      if (task.permissionMode && session.config && session.boot) {
        session.config.permissionMode = task.permissionMode;
        session.boot.agent.config.permissionMode = task.permissionMode;
      }

      emit('agent:scheduled-run', { name: task.name, taskId: task.id, runId });
      const sent = await sendMessage(promptText);
      if (!sent) {
        throw new Error('Could not start the run. Select a workspace folder and try again.');
      }
      if (timedOut) throw new Error(`The run was stopped at its time limit (${Math.round(capMs! / 60_000)} minutes).`);
      if (overBudget) throw new Error('The run was stopped at its spending limit.');

      const pullRequestNote = await deps.automation?.finish(task, session.boot!.agent.workspace.root);
      const summary = [extractLastAssistantSummary(session.boot!.agent), pullRequestNote].filter(Boolean).join('\n');
      const durationMs = Date.now() - started;
      const finishedAt = new Date().toISOString();
      const provider = getStorageProvider(storeRoot);

      provider.schedules.updateScheduleRunMeta(task.id, {
        lastRunAt: runAt,
        lastRunStatus: 'success',
        lastRunSummary: summary,
        lastRunDurationMs: durationMs,
      }, storeRoot);
      provider.schedules.updateRun(task.id, runId, {
        status: 'success',
        output: summary,
        finishedAt,
        durationMs,
        sessionName: session.config!.sessionName,
      }, storeRoot);
    } catch (e: unknown) {
      const message = turnErrorMessage(e, session.config?.model);
      const durationMs = Date.now() - started;
      const provider = getStorageProvider(storeRoot);
      provider.schedules.updateScheduleRunMeta(task.id, {
        lastRunAt: runAt,
        lastRunStatus: 'error',
        lastRunSummary: message.slice(0, 500),
        lastRunDurationMs: durationMs,
      }, storeRoot);
      provider.schedules.updateRun(task.id, runId, {
        status: 'error',
        error: message.slice(0, 500),
        finishedAt: new Date().toISOString(),
        durationMs,
        sessionName: session.config?.sessionName,
      }, storeRoot);
      emit('agent:error', { message });
      throw e;
    } finally {
      clearTimeout(capTimer);
      stopWatchingSpend();
      if (snapshot && viewingScheduleRun?.runId !== runId) {
        try {
          await restoreSessionSnapshot(snapshot);
        } catch {
          // Best-effort restore after background schedule run.
        }
      }
      emit('agent:schedule-run-end', { taskId: task.id, runId });
      pushState();
    }
  }

  /** Both cron and manual runs reserve the same session and release it even if setup fails. */
  function launchScheduledTurn(task: ScheduledTask, storeRoot: string, payload?: string): Promise<void> {
    const sessionName = `sched-${task.id.slice(0, 24)}-${Date.now()}`;
    const snapshot = captureSessionSnapshot();
    activeScheduleRuns.add(task.id);

    try {
      const ctx = beginScheduleRunRecord(task, storeRoot, sessionName);
      liveScheduleRunSessions.set(ctx.runId, { taskId: task.id, sessionName });
      return executeScheduleAgentTurn(task, storeRoot, { ...ctx, sessionName }, snapshot, payload)
        .finally(() => {
          liveScheduleRunSessions.delete(ctx.runId);
          activeScheduleRuns.delete(task.id);
        });
    } catch (error) {
      activeScheduleRuns.delete(task.id);
      throw error;
    }
  }

  /** A run in its own worktree is a Code run, whatever mode the schedule was created in. */
  function effectiveTask(task: ScheduledTask): ScheduledTask {
    return deps.automation?.get(task.id)?.worktree ? { ...task, agentMode: 'build' } : task;
  }

  async function executeScheduledTask(
    storedTask: ScheduledTask,
    storeRoot: string,
    options?: { manual?: boolean; payload?: string }
  ): Promise<void> {
    const task = effectiveTask(storedTask);
    if (!session.boot || !session.config) {
      if (options?.manual) throw new Error('Agent not initialized');
      return;
    }

    if (isProcessing() || activeScheduleRuns.has(task.id)) {
      const skippedAt = new Date().toISOString();
      getStorageProvider(storeRoot).schedules.updateScheduleRunMeta(task.id, {
        lastRunAt: skippedAt,
        lastRunStatus: 'skipped',
        lastRunSummary: 'Agent is busy with another task.',
      }, storeRoot);
      if (options?.manual) throw new Error('Agent is busy — wait for the current task to finish');
      pushState();
      return;
    }

    // A triggered run does not start over the open pull request of its previous run.
    const blocked = await deps.automation?.blockedReason(task);
    if (blocked) {
      getStorageProvider(storeRoot).schedules.updateScheduleRunMeta(task.id, {
        lastRunAt: new Date().toISOString(),
        lastRunStatus: 'skipped',
        lastRunSummary: blocked,
      }, storeRoot);
      if (options?.manual) throw new Error(blocked);
      pushState();
      return;
    }

    const ready = await ensureScheduleWorkspace(task, { promptIfMissing: options?.manual });
    if (!ready) {
      const skippedAt = new Date().toISOString();
      getStorageProvider(storeRoot).schedules.updateScheduleRunMeta(task.id, {
        lastRunAt: skippedAt,
        lastRunStatus: 'skipped',
        lastRunSummary: 'No workspace folder selected for this schedule.',
      }, storeRoot);
      if (options?.manual) throw new Error('A workspace folder is required to run this schedule');
      pushState();
      return;
    }

    try {
      await launchScheduledTurn(task, storeRoot, options?.payload);
    } catch {
      // Cron runs record errors in history; no rethrow.
    }
  }

  function scheduleRunWorkspace(task: ScheduledTask, sessionName?: string): string {
    const mode = task.agentMode === 'build' ? 'build' : 'cowork';
    if (sessionName) {
      return task.workDir
        ? path.resolve(task.workDir)
        : mode === 'build'
          ? getCodeWorkspaceFolder() ?? getDesktopAppRoot()
          : getCoworkWorkspaceFolder() ?? getDesktopAppRoot();
    }
    return task.workDir ? path.resolve(task.workDir) : getDesktopAppRoot();
  }

  async function runScheduledTask(task: ScheduledTask): Promise<void> {
    await executeScheduledTask(task, globalScheduleStoreRoot());
  }

  async function runScheduleById(taskId: string): Promise<DesktopAgentState> {
    if (!session.config || !session.boot) throw new Error('Agent not initialized');

    const found = findScheduleById(taskId);
    if (!found) throw new Error('Schedule not found');

    if (activeScheduleRuns.has(taskId)) {
      throw new Error('This schedule is already running');
    }

    if (isProcessing()) {
      throw new Error('Agent is busy — wait for the current task to finish');
    }

    const task = effectiveTask(found.task);
    // "Run now" follows the same rule as a timed run: not over the previous run's open pull request.
    const blocked = await deps.automation?.blockedReason(task);
    if (blocked) throw new Error(blocked);

    const ready = await ensureScheduleWorkspace(task, { promptIfMissing: true });
    if (!ready) {
      throw new Error('A workspace folder is required to run this schedule');
    }

    // Read before the run starts: opening the run's chat replaces the open one for a moment.
    const before = readState();
    void launchScheduledTurn(task, found.storeRoot).catch(() => {
      // Errors are persisted on the run record and emitted via agent:error.
    });

    return before;
  }

  function getScheduleRuns(scheduleId: string): ScheduleRun[] {
    const found = findScheduleById(scheduleId);
    if (!found) return [];
    const runs = getStorageProvider(found.storeRoot).schedules.listRuns(scheduleId, found.storeRoot);
    return Array.isArray(runs) ? runs : [];
  }

  async function viewScheduleRunById(runId: string): Promise<DesktopAgentState> {
    if (!session.config || !session.boot) throw new Error('Agent not initialized');

    const found = findScheduleRunById(runId);
    if (!found) throw new Error('Schedule run not found');

    viewingScheduleRun = {
      runId: found.run.id,
      scheduleId: found.task.id,
      scheduleName: found.task.name,
      startedAt: found.run.startedAt,
    };

    const mode = found.task.agentMode === 'build' ? 'build' : 'cowork';
    const live = liveScheduleRunSessions.get(runId);
    const sessionName = found.run.sessionName ?? live?.sessionName;

    if (found.run.status === 'running' && live && sessionName) {
      if (session.config.sessionName !== sessionName && activeScheduleRuns.has(found.task.id)) {
        await waitForScheduleSession(sessionName, 30_000);
      }
      if (session.config.sessionName === sessionName && session.boot) {
        pushState();
        return readState();
      }
    }

    const workspace = scheduleRunWorkspace(found.task, found.run.sessionName);

    if (found.run.sessionName) {
      await initAgent(workspace, found.run.sessionName, mode, {
        coworkProjectId: found.task.coworkProjectId,
        connectedDirs: [],
      });
    } else {
      await setAgentMode(mode);
    }

    pushState();
    return readState();
  }

  function clearViewingScheduleRun(): void {
    viewingScheduleRun = null;
    pushState();
  }

  async function saveScheduledTask(input: ScheduleInput): Promise<DesktopAgentState> {
    if (!session.config || !session.boot) throw new Error('Agent not initialized');
    const storeRoot = globalScheduleStoreRoot();
    const runWorkDir = input.workDir
      ? path.resolve(input.workDir)
      : getCoworkWorkspaceFolder() ?? getCodeWorkspaceFolder() ?? getDesktopAppRoot();
    const now = new Date().toISOString();
    const cron = frequencyToCron(input.frequency, input.customCron);
    const enabled = input.enabled ?? (input.frequency !== 'manual' && cron.length > 0);
    const existing = input.id ? findGlobalScheduleById(input.id) ?? undefined : undefined;

    const task: ScheduledTask = {
      id: input.id ?? `sched-${Date.now()}`,
      name: input.name,
      description: input.description,
      prompt: input.prompt,
      frequency: input.frequency,
      cron,
      agentMode: existing?.agentMode ?? 'cowork',
      enabled,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
      coworkProjectId: input.coworkProjectId ?? session.config.coworkProjectId,
      workDir: runWorkDir,
      permissionMode: input.permissionMode ?? session.config.permissionMode,
      createdWith: input.createdWith ?? existing?.createdWith ?? 'manual',
    };

    // Validated before anything is saved, so a bad option leaves the schedule as it was.
    if (input.automation !== undefined) deps.automation?.save(task.id, input.automation);
    saveGlobalSchedule(task);
    startScheduleRunner(storeRoot, runScheduledTask);
    pushState();
    return readState();
  }

  async function removeScheduledTask(taskId: string): Promise<DesktopAgentState> {
    if (!session.config || !session.boot) throw new Error('Agent not initialized');
    deleteGlobalSchedule(taskId);
    deps.automation?.remove(taskId);
    startScheduleRunner(globalScheduleStoreRoot(), runScheduledTask);
    pushState();
    return readState();
  }

  /** Start a schedule because its event happened; resolves when the run has finished. */
  async function runTriggeredTask(task: ScheduledTask, payload: string): Promise<void> {
    await executeScheduledTask(task, globalScheduleStoreRoot(), { payload });
  }

  function isScheduleRunning(taskId: string): boolean {
    return activeScheduleRuns.has(taskId);
  }

  function getSchedules(): ScheduledTask[] {
    return listGlobalSchedules();
  }

  return {
    runScheduleById, getScheduleRuns, viewScheduleRunById, clearViewingScheduleRun,
    saveScheduledTask, removeScheduledTask, getSchedules,
    runTriggeredTask, isScheduleRunning,
    get viewingScheduleRun() { return viewingScheduleRun; },
    get hasActiveRuns() { return activeScheduleRuns.size > 0; },
    resetView() { viewingScheduleRun = null; },
    start() { startScheduleRunner(globalScheduleStoreRoot(), runScheduledTask); },
    stop: stopScheduleRunner,
  };
}

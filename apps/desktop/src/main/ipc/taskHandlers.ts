import { type IpcMainInvokeEvent } from 'electron';
import {
  clearFinishedBackgroundTasks,
  listBackgroundTasks,
  readBackgroundTaskOutput,
  stopBackgroundTaskById,
} from '@flexcrew/core/services/tasks/taskManager.js';
import {
  saveScheduledTask,
  removeScheduledTask,
  runScheduleById,
  getScheduleRuns,
  viewScheduleRunById,
  clearViewingScheduleRun,
  getCurrentState,
  startRemoteChat,
  startServerChat,
  stopOpenChatSubagent,
  openChatMemory,
  deleteOpenChatMemory,
  saveOpenChatMemory,
  openChatSavedRules,
  removeOpenChatSavedRule,
  openChatSpecialistBranches,
  removeOpenChatSpecialistBranch,
} from '../agentHost.js';
import { MEMORY_SCOPES, type MemoryScope } from '@flexcrew/core/services/memory/agentMemory.js';
import { getSubagentDetailFor } from '@flexcrew/core/services/agent/subagentRegistry.js';
import { devServersOf, getDevServerManager } from '@flexcrew/core/services/preview/runtime.js';
import { remoteHost } from '../remote/remoteHost.js';
import { logWatchHost } from '../server/logWatchRuntime.js';
import { readComparePicture } from '../design/designCompareHost.js';
import type { ScheduleInput } from '../../shared/types/workspace.js';

/** The work a user confirmed losing, as the renderer passes it back: two bounded lists of strings, nothing else. */
function parseWorktreeWork(value: unknown): { uncommitted: string[]; unpushed: string[] } {
  const work = value as { uncommitted?: unknown; unpushed?: unknown } | null;
  const strings = (list: unknown): list is string[] => Array.isArray(list) && list.length <= 5000 && list.every(item => typeof item === 'string' && item.length <= 2000);
  if (!work || !strings(work.uncommitted) || !strings(work.unpushed)) throw new Error('Invalid confirmation.');
  return { uncommitted: work.uncommitted, unpushed: work.unpushed };
}

const isMemoryScope = (value: unknown): value is MemoryScope => (MEMORY_SCOPES as readonly unknown[]).includes(value);

export function registerTaskAndScheduleHandlers(
  handle: (channel: string, handler: (event: IpcMainInvokeEvent, ...args: any[]) => any) => void
): void {
  // Background task management
  // The open chat's folder only: another chat's tasks are neither listed nor stoppable from this window.
  const openRoot = (): string => getCurrentState()?.projectRoot ?? '';
  handle('tasks:list', () => listBackgroundTasks(openRoot()));

  // The end of a task's log, for the user. The host checks the id against its own tasks.
  handle('tasks:output', (_e, taskId: unknown) => {
    const root = getCurrentState()?.projectRoot;
    return root && typeof taskId === 'string' ? readBackgroundTaskOutput(root, taskId) : '';
  });

  handle('tasks:clear-finished', () => clearFinishedBackgroundTasks(openRoot()));

  handle('tasks:stop', (_e, taskId: unknown) => {
    if (typeof taskId !== 'string') throw new Error('Invalid task id.');
    stopBackgroundTaskById(taskId, openRoot());
    return listBackgroundTasks(openRoot());
  });

  // Dev servers the agent started with preview_start, for the open chat only. Stopping one is the
  // user's click on a process this chat started; the chat can never reach another chat's servers.
  handle('preview:list', () => {
    const chat = getCurrentState()?.sessionName;
    return chat ? devServersOf(chat) : [];
  });

  handle('preview:logs', (_e, name: unknown) => {
    const chat = getCurrentState()?.sessionName;
    if (!chat || typeof name !== 'string' || name.length > 100) return '';
    try {
      return getDevServerManager().logs(chat, name).output;
    } catch {
      return '';
    }
  });

  handle('preview:stop', (_e, name: unknown) => {
    const chat = getCurrentState()?.sessionName;
    if (chat && typeof name === 'string' && name.length <= 100) getDevServerManager().stop(chat, name);
    return chat ? devServersOf(chat) : [];
  });

  // One of the open chat's specialists with what it has done so far, for the pane that follows it.
  // Read only, and only the open chat's own: another chat's specialist looks like a missing one.
  handle('subagents:detail', (_e, id: unknown) => {
    const chat = getCurrentState()?.sessionName;
    return chat && typeof id === 'string' && id.length <= 80 ? getSubagentDetailFor(chat, id) : null;
  });

  // Stop a specialist the open chat's agent left working in the background. Only the open chat's
  // own, and only one that is still running; anything else is a no-op that reports false.
  // The agent's own notes for the open chat's project: listed for the user, who may delete any of them.
  // The note name and contents are checked again by the store.
  handle('memory:list', (_e, sessionName: unknown) => openChatMemory(sessionName));
  handle('memory:delete', (_e, sessionName: unknown, scope: unknown, name: unknown) => isMemoryScope(scope) && typeof name === 'string' && name.length <= 60 && deleteOpenChatMemory(sessionName, scope, name));
  // The user corrects a note. Only short strings are passed on; the store validates the note itself.
  handle('memory:save', (_e, sessionName: unknown, scope: unknown, input: unknown) => {
    const note = input as Partial<Record<'name' | 'description' | 'type' | 'content', unknown>> | null;
    const fields = [note?.name, note?.description, note?.type, note?.content];
    if (!isMemoryScope(scope) || !fields.every((field): field is string => typeof field === 'string' && field.length <= 4000)) throw new Error('Invalid note.');
    return saveOpenChatMemory(sessionName, scope, { name: fields[0], description: fields[1], type: fields[2], content: fields[3] });
  });

  // Housekeeping for the open chat's project: the approval rules the user saved, and the branches
  // specialists left. Both only list and remove; removing a branch that holds work needs the listed work confirmed.
  handle('project:saved-rules', (_e, sessionName: unknown) => openChatSavedRules(sessionName));
  handle('project:remove-rule', (_e, sessionName: unknown, id: unknown) => typeof id === 'string' && id.length <= 2000 && removeOpenChatSavedRule(sessionName, id));
  handle('project:specialist-branches', (_e, sessionName: unknown) => openChatSpecialistBranches(sessionName));
  handle('project:remove-specialist-branch', (_e, sessionName: unknown, id: unknown, confirmedLoss?: unknown) => {
    if (typeof id !== 'string' || id.length > 80) throw new Error('Invalid branch.');
    return removeOpenChatSpecialistBranch(sessionName, id, confirmedLoss === undefined || confirmedLoss === null ? undefined : parseWorktreeWork(confirmedLoss));
  });

  handle('subagents:stop', (_e, sessionName: unknown, id: unknown) => typeof id === 'string' && id.length <= 80 && stopOpenChatSubagent(sessionName, id));

  // A picture kept by compare_to_design, for its card (the id and side are validated by the host).
  handle('design-compare:image', (_e, id: unknown, side: unknown) => readComparePicture(id, side));

  // Saved remote machines (SSH, WSL). Each call is the user's own action; the host validates everything.
  handle('remote:list', () => remoteHost.list());
  handle('remote:save', (_e, input: unknown) => remoteHost.save(input));
  handle('remote:delete', (_e, id: unknown) => remoteHost.remove(id));
  handle('remote:passwords', () => remoteHost.passwordState());
  handle('remote:set-password', (_e, id: unknown, password: unknown) => remoteHost.setPassword(id, password));
  handle('remote:forget-password', (_e, id: unknown) => remoteHost.forgetPassword(id));
  handle('remote:test', (_e, id: unknown) => remoteHost.test(id));
  handle('remote:start-chat', (_e, id: unknown, folder: unknown) => startRemoteChat(id, folder));
  handle('remote:shell-line', (_e, id: unknown) => remoteHost.shellLine(id));
  handle('server:start-chat', (_e, id: unknown) => startServerChat(id));

  // Log watches (Server mode). The agent adds them through its tool after the user's approval; here
  // the user lists, pauses, removes them and dismisses alerts. The host checks every id.
  handle('server:watches', () => logWatchHost.list());
  handle('server:watch-enabled', (_e, id: unknown, enabled: unknown) => logWatchHost.setEnabled(id, enabled));
  handle('server:watch-remove', (_e, id: unknown) => logWatchHost.remove(id));
  handle('server:alert-dismiss', (_e, id: unknown) => logWatchHost.dismiss(id));

  // Schedule task management
  handle('agent:save-schedule', async (_e, input: ScheduleInput) => {
    return saveScheduledTask(input);
  });

  handle('agent:delete-schedule', async (_e, id: string) => {
    return removeScheduledTask(id);
  });

  handle('agent:run-schedule', async (_e, id: string) => {
    return runScheduleById(id);
  });

  handle('agent:get-schedule-runs', (_e, scheduleId: string) => {
    return getScheduleRuns(scheduleId);
  });

  handle('agent:view-schedule-run', async (_e, runId: string) => {
    return viewScheduleRunById(runId);
  });

  handle('agent:clear-viewing-schedule-run', () => {
    clearViewingScheduleRun();
    return getCurrentState();
  });
}

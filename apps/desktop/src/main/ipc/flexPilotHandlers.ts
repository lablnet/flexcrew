import type { IpcHandle } from './ipcTypes.js';
import type { FlexPilotHost } from '../flexPilot/flexPilotHost.js';
import type { FlexPilotMcpInfo, FlexPilotWindowRequest } from '../../shared/types/flexPilotBar.js';
import { parseHandoffPrompt } from '../../shared/flexPilotHandoff.js';

/** The bar's own window, as its routes need it. */
export interface FlexPilotBarPort {
  show(): Promise<void>;
  hide(): void;
  resize(height: unknown, pixelRatio?: unknown): void;
  /** How an AI agent is set up to use Flex Pilot over MCP (Settings, the app window only). */
  mcpInfo(): FlexPilotMcpInfo;
  /** What the first-run introduction needs: the platform and whether memory is on. */
  welcomeFacts(): { platform: string; memoryOn: boolean };
  /** Open an OS privacy page by its fixed name; false for anything else. */
  openPrivacyPage(target: unknown): boolean;
  /** Put text on the clipboard (an answer the user chose to copy). */
  copy(text: unknown): boolean;
  /** Bring the app window forward and ask it to do something for the bar. */
  toWindow(request: FlexPilotWindowRequest): void;
}

/** Flex Pilot routes. The window only asks; the host checks every argument and owns the run. */
export function registerFlexPilotHandlers(handle: IpcHandle, pilot: FlexPilotHost, bar: FlexPilotBarPort): void {
  handle('flex-pilot:state', () => pilot.state());
  handle('flex-pilot:start', (_event, request: unknown) => pilot.start(request));
  handle('flex-pilot:stop', () => pilot.stop());
  handle('flex-pilot:steer', (_event, id: unknown, text: unknown) => pilot.steer(id, text));
  handle('flex-pilot:readiness', () => pilot.readiness());
  handle('flex-pilot:notes', () => pilot.notes());
  handle('flex-pilot:notes-instructions', (_event, text: unknown) => pilot.setInstructions(text));
  handle('flex-pilot:notes-add', (_event, app: unknown, text: unknown) => pilot.addAppNote(app, text));
  handle('flex-pilot:notes-remove', (_event, app: unknown, index: unknown) => pilot.removeAppNote(app, index));
  handle('flex-pilot:notes-reset', () => pilot.resetNotes());
  handle('flex-pilot:memory', () => pilot.memory());
  handle('flex-pilot:memory-forget', (_event, kind: unknown, index: unknown) => pilot.forgetMemory(kind, index));
  handle('flex-pilot:memory-clear', () => pilot.clearMemory());
  handle('flex-pilot:flagged', () => pilot.flaggedSteps());
  handle('flex-pilot:flagged-clear', () => pilot.clearFlaggedSteps());
  handle('flex-pilot:mcp-info', () => bar.mcpInfo());
  handle('flex-pilot:history', () => pilot.history());
  handle('flex-pilot:history-clear', () => pilot.clearHistory());
  handle('flex-pilot:replay', (_event, id: unknown) => pilot.replay(id));
  handle('flex-pilot:usage', () => pilot.usage());
  handle('flex-pilot:tasks', () => pilot.tasks());
  handle('flex-pilot:task-queue', (_event, request: unknown) => pilot.queueTask(request));
  handle('flex-pilot:task-start', (_event, id: unknown, request: unknown) => pilot.startTask(id, request));
  handle('flex-pilot:task-remove', (_event, id: unknown) => pilot.removeTask(id));
  handle('flex-pilot:routines', () => pilot.routines());
  handle('flex-pilot:routine-save', (_event, id: unknown, name: unknown) => pilot.saveRoutine(id, name));
  handle('flex-pilot:routine-remove', (_event, name: unknown) => pilot.removeRoutine(name));
  handle('flex-pilot:routine-rename', (_event, name: unknown, newName: unknown) => pilot.renameRoutine(name, newName));
  handle('flex-pilot:answer', (_event, id: unknown, approved: unknown) => pilot.answer(id, approved));
  handle('flex-pilot:hold', (_event, id: unknown, holding: unknown) => pilot.hold(id, holding));
  // From a live voice call (the call engines run in this window).
  handle('flex-pilot:call-task', (_event, task: unknown, mode: unknown, app: unknown) => pilot.callTask(task, mode, app));
  handle('flex-pilot:call-stop', () => pilot.callStop());
  handle('flex-pilot:call-ended', () => pilot.callEnded());
  // The bar (and the app window, for show-bar): the bar itself, and requests to the app window.
  handle('flex-pilot:show-bar', () => bar.show());
  handle('flex-pilot-bar:hide', () => bar.hide());
  handle('flex-pilot-bar:resize', (_event, height: unknown, pixelRatio: unknown) => bar.resize(height, pixelRatio));
  handle('flex-pilot-bar:copy', (_event, text: unknown) => bar.copy(text));
  handle('flex-pilot-bar:welcome-facts', () => bar.welcomeFacts());
  handle('flex-pilot-bar:open-fix', (_event, target: unknown) => {
    if (target === 'flex-pilot-settings') {
      bar.toWindow({ action: 'open-settings' });
      return true;
    }
    return bar.openPrivacyPage(target);
  });
  handle('flex-pilot-bar:open-settings', () => bar.toWindow({ action: 'open-settings' }));
  handle('flex-pilot-bar:continue-in-chat', (_event, prompt: unknown) => {
    const text = parseHandoffPrompt(prompt);
    // Only a draft: the app window puts it in a new chat's box and never sends it.
    if (text) bar.toWindow({ action: 'continue-in-chat', prompt: text });
  });
}

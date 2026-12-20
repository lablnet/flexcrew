import { contextBridge, ipcRenderer } from 'electron';
import type { FlexPilotBarApi } from '../shared/types/flexPilotBar.js';

/*
 * Scoped preload surface for the Flex Pilot bar (principle of least privilege).
 *
 * The window is sandboxed, so this file imports nothing but `electron` (types are erased) and stays
 * self-contained. Every channel invoked here must be listed in `FLEX_PILOT_BAR_ALLOWED_CHANNELS`
 * (main/ipcSecurity.ts).
 */
function listen<T>(channel: string, cb: (payload: T) => void): () => void {
  const listener = (_event: unknown, payload: T) => cb(payload);
  ipcRenderer.on(channel, listener);
  return () => ipcRenderer.removeListener(channel, listener);
}

const flexPilotBarApi: FlexPilotBarApi = {
  state: () => ipcRenderer.invoke('flex-pilot:state'),
  start: (request) => ipcRenderer.invoke('flex-pilot:start', request),
  stop: () => ipcRenderer.invoke('flex-pilot:stop'),
  answer: (id, approved) => ipcRenderer.invoke('flex-pilot:answer', id, approved),
  hold: (id, holding) => ipcRenderer.invoke('flex-pilot:hold', id, holding),
  steer: (id, text) => ipcRenderer.invoke('flex-pilot:steer', id, text),
  readiness: () => ipcRenderer.invoke('flex-pilot:readiness'),
  history: () => ipcRenderer.invoke('flex-pilot:history'),
  clearHistory: () => ipcRenderer.invoke('flex-pilot:history-clear'),
  replay: (id) => ipcRenderer.invoke('flex-pilot:replay', id),
  usage: () => ipcRenderer.invoke('flex-pilot:usage'),
  tasks: () => ipcRenderer.invoke('flex-pilot:tasks'),
  queueTask: (request) => ipcRenderer.invoke('flex-pilot:task-queue', request),
  startTask: (id, request) => ipcRenderer.invoke('flex-pilot:task-start', id, request),
  removeTask: (id) => ipcRenderer.invoke('flex-pilot:task-remove', id),
  welcomeFacts: () => ipcRenderer.invoke('flex-pilot-bar:welcome-facts'),
  openFix: (target) => ipcRenderer.invoke('flex-pilot-bar:open-fix', target),
  routines: () => ipcRenderer.invoke('flex-pilot:routines'),
  saveRoutine: (id, name) => ipcRenderer.invoke('flex-pilot:routine-save', id, name),
  removeRoutine: (name) => ipcRenderer.invoke('flex-pilot:routine-remove', name),
  renameRoutine: (name, newName) => ipcRenderer.invoke('flex-pilot:routine-rename', name, newName),
  onEvent: (cb) => listen('flex-pilot:event', cb),
  onSummon: (cb) => listen('flex-pilot:summon', cb),
  hide: () => ipcRenderer.invoke('flex-pilot-bar:hide'),
  resize: (height, pixelRatio) => ipcRenderer.invoke('flex-pilot-bar:resize', height, pixelRatio),
  copy: (text) => ipcRenderer.invoke('flex-pilot-bar:copy', text),
  openSettings: () => ipcRenderer.invoke('flex-pilot-bar:open-settings'),
  continueInChat: (prompt) => ipcRenderer.invoke('flex-pilot-bar:continue-in-chat', prompt),
  transcribeAudio: (input) => ipcRenderer.invoke('voice:transcribe', input),
  synthesizeSpeech: (input) => ipcRenderer.invoke('voice:synthesize', input),
};

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('flexPilotBarApi', flexPilotBarApi);
} else {
  (window as unknown as { flexPilotBarApi: FlexPilotBarApi }).flexPilotBarApi = flexPilotBarApi;
}

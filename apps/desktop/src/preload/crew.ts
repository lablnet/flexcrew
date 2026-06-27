import { contextBridge, ipcRenderer } from 'electron';
import type {
  CrewActionType,
  CrewWindowApi,
  TranscribeAudioInput,
  VoicePresenceSnapshot,
} from '../shared/types/voice.js';

/** Scoped preload surface for the floating Desktop Crew companion window (principle of least privilege). */
const crewApi: CrewWindowApi = {
  getState: () => ipcRenderer.invoke('crew:get-state'),
  setInteractive: (interactive: boolean) => ipcRenderer.invoke('crew:set-interactive', interactive),
  moveBy: (dx: number, dy: number) => ipcRenderer.invoke('crew:move-by', dx, dy),
  snapPosition: () => ipcRenderer.invoke('crew:snap-position'),
  hide: () => ipcRenderer.invoke('crew:set-visible', false),
  focusMain: () => ipcRenderer.invoke('crew:focus-main'),
  sendQuickPrompt: (text: string) => ipcRenderer.invoke('crew:quick-prompt', text),
  transcribeAudio: (request: TranscribeAudioInput) => ipcRenderer.invoke('voice:transcribe', request),
  triggerAction: (action: CrewActionType) => ipcRenderer.invoke('crew:trigger-action', action),
  onPresenceUpdate: (cb: (snapshot: VoicePresenceSnapshot) => void) => {
    const listener = (_event: unknown, snapshot: VoicePresenceSnapshot) => cb(snapshot);
    ipcRenderer.on('voice:presence-update', listener);
    return () => ipcRenderer.removeListener('voice:presence-update', listener);
  },
};

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('crewApi', crewApi);
} else {
  (window as unknown as { crewApi: CrewWindowApi }).crewApi = crewApi;
}

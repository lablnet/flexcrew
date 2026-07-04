import { contextBridge, ipcRenderer } from 'electron';
import type {
  CrewActionType,
  CrewApprovalChoice,
  CrewWindowApi,
  TranscribeAudioInput,
  VoicePresenceSnapshot,
  VoicePresenceWire,
} from '../shared/types/voice.js';

/*
 * Scoped preload surface for the floating Desktop Crew companion window (principle of least privilege).
 *
 * This preload runs sandboxed, so it must import nothing but `electron` (types are erased) and must
 * stay self-contained: a shared runtime chunk could not be `require`d from a sandboxed preload.
 * Every channel invoked here must be listed in `CREW_ALLOWED_CHANNELS` (main/ipcSecurity.ts).
 */

/** Last avatar received; the host sends it only when it changes (see `VoicePresenceWire`). */
let avatarDataUrl: string | undefined;

function withAvatar(wire: VoicePresenceWire): VoicePresenceSnapshot {
  if (wire.avatarChanged) avatarDataUrl = wire.crewCustomAvatarDataUrl;
  const { avatarChanged: _changed, ...snapshot } = wire;
  return { ...snapshot, crewCustomAvatarDataUrl: avatarDataUrl };
}

const crewApi: CrewWindowApi = {
  getState: async () => {
    const state = (await ipcRenderer.invoke('crew:get-state')) as { visible: boolean; presence: VoicePresenceSnapshot };
    // Request/response snapshots are always complete; remember the avatar for later broadcasts.
    avatarDataUrl = state.presence.crewCustomAvatarDataUrl;
    return state;
  },
  setInteractive: (interactive: boolean) => ipcRenderer.invoke('crew:set-interactive', interactive),
  moveBy: (dx: number, dy: number) => ipcRenderer.invoke('crew:move-by', dx, dy),
  snapPosition: () => ipcRenderer.invoke('crew:snap-position'),
  hide: () => ipcRenderer.invoke('crew:set-visible', false),
  focusMain: () => ipcRenderer.invoke('crew:focus-main'),
  sendQuickPrompt: (text: string) => ipcRenderer.invoke('crew:quick-prompt', text),
  transcribeAudio: (request: TranscribeAudioInput) => ipcRenderer.invoke('voice:transcribe', request),
  triggerAction: (action: CrewActionType) => ipcRenderer.invoke('crew:trigger-action', action),
  resolveApproval: (id: string, choice: CrewApprovalChoice) => ipcRenderer.invoke('crew:resolve-approval', id, choice),
  onPresenceUpdate: (cb: (snapshot: VoicePresenceSnapshot) => void) => {
    const listener = (_event: unknown, wire: VoicePresenceWire) => cb(withAvatar(wire));
    ipcRenderer.on('voice:presence-update', listener);
    return () => ipcRenderer.removeListener('voice:presence-update', listener);
  },
};

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('crewApi', crewApi);
} else {
  (window as unknown as { crewApi: CrewWindowApi }).crewApi = crewApi;
}

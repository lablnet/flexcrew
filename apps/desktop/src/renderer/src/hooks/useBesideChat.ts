import { useMemo } from 'react';
import { useSettingsSnapshot } from './useSettingsSnapshot.js';
import { fileToBase64 } from '../lib/fileToBase64.js';
import { useLiveChat, type LiveChatApi } from './useLiveChat.js';

/** The adapter for the pane beside the open chat: every call names the chat, and the host refuses any other. */
function besideApi(name: string): LiveChatApi {
  return {
    open: () => window.agentApi.besideOpen(name),
    close: () => { void window.agentApi.besideClose().catch(() => undefined); },
    send: (text, attachments) => window.agentApi.besideSend(name, text, attachments),
    stage: async files => window.agentApi.stageAttachmentBlobs(name, await Promise.all(files.map(async file => ({ name: file.name, mimeType: file.type || undefined, data: await fileToBase64(file) })))),
    steer: (id, text, attachments) => window.agentApi.besideSteer(name, id, text, attachments),
    unsteer: id => { void window.agentApi.besideWithdrawSteer(name, id).catch(() => undefined); },
    interrupt: () => { void window.agentApi.besideInterrupt(name); },
    approve: (id, choice) => { void window.agentApi.besideApprove(name, id, choice); },
    onEvent: cb => window.agentApi.onBesideEvent(event => { if (event.sessionName === name) cb(event); }),
  };
}

/**
 * A Code chat shown beside the open one, with its own composer. `name` is null when no writable
 * chat is shown. Leaving (another chat, pane closed) closes the host's beside slot: a working chat
 * keeps going.
 */
export function useBesideChat(name: string | null) {
  const api = useMemo(() => (name ? besideApi(name) : null), [name]);
  const addToRunningTurn = useSettingsSnapshot().snapshot?.preferences.addToRunningTurn ?? true;
  return useLiveChat(api, { addToTurnOnSend: addToRunningTurn });
}

export type BesideChatController = ReturnType<typeof useBesideChat>;

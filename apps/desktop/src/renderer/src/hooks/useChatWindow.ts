import { useMemo } from 'react';
import { fileToBase64 } from '../lib/fileToBase64.js';
import { useLiveChat, type LiveChatApi } from './useLiveChat.js';

/** The adapter for a chat window: the host knows which chat the window is bound to, so nothing here names one. */
function windowApi(): LiveChatApi {
  const api = window.chatWindowApi;
  return {
    open: () => api.getState(),
    close: () => undefined,
    send: (text, attachments) => api.send(text, attachments),
    stage: async files => api.stage(await Promise.all(files.map(async file => ({ name: file.name, mimeType: file.type || undefined, data: await fileToBase64(file) })))),
    steer: (id, text, attachments) => api.steer(id, text, attachments),
    unsteer: id => { void api.withdrawSteer(id).catch(() => undefined); },
    interrupt: () => { void api.interrupt(); },
    approve: (id, choice) => { void api.approve(id, choice); },
    onEvent: cb => api.onEvent(cb),
  };
}

export function useChatWindow() {
  const api = useMemo(windowApi, []);
  const live = useLiveChat(api);
  // Close this window and open the chat in the main window.
  return { ...live, openInApp: () => { void window.chatWindowApi.openInApp(); } };
}

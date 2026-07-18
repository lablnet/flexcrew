import { useMemo } from 'react';
import { useLiveChat, type LiveChatApi } from './useLiveChat.js';

/** The adapter for a chat window: the host knows which chat the window is bound to, so nothing here names one. */
function windowApi(): LiveChatApi {
  const api = window.chatWindowApi;
  return {
    open: () => api.getState(),
    close: () => undefined,
    send: text => api.send(text),
    interrupt: () => { void api.interrupt(); },
    approve: (id, choice) => { void api.approve(id, choice); },
    onEvent: cb => api.onEvent(cb),
  };
}

export function useChatWindow() {
  const api = useMemo(windowApi, []);
  return useLiveChat(api);
}

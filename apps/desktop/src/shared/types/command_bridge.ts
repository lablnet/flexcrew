import type { ChatMessage } from './chat.js';

export interface DesktopCommandUiHooks {
  appendLiveMessage: (message: ChatMessage) => void;
  msgId: () => string;
  setProcessing: (processing: boolean, status?: string) => void;
  pushState: () => void;
}
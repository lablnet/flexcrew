/** Which chat each chat shows in its "Chat" pane, remembered across restarts. A bad value reads as none. */
const PREFIX = 'flexcrew.chatview.v1.';

export function readChatViewChoice(sessionName: string | undefined): string | null {
  if (!sessionName) return null;
  try {
    const value = window.localStorage.getItem(`${PREFIX}${sessionName}`);
    return value && value.length <= 255 ? value : null;
  } catch {
    return null;
  }
}

export function writeChatViewChoice(sessionName: string | undefined, target: string | null): void {
  if (!sessionName) return;
  try {
    if (target) window.localStorage.setItem(`${PREFIX}${sessionName}`, target);
    else window.localStorage.removeItem(`${PREFIX}${sessionName}`);
  } catch {
    // Storage unavailable: the choice lasts for this session.
  }
}

/**
 * The turn-timer key of a chat. The open chat and the same chat shown beside another one share it,
 * so moving a chat between the two keeps its running clock.
 */
export function chatTimerKey(sessionName: string | undefined): string {
  return `chat:${sessionName ?? 'none'}`;
}

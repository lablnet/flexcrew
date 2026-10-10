/**
 * What the host answers when the user clicks "Start in a new chat" on a suggested task:
 * - `started`: the task runs in a nested chat under the open chat;
 * - `unavailable`: this chat cannot have nested chats right now (the rules in core's
 *   `nestedSession.ts`), and nothing was created, so the caller may open an ordinary new chat instead;
 * - `failed`: starting was tried and did not work; `reason` says why.
 */
export type NestedCardStart =
  | { status: 'started'; sessionName: string; title: string }
  | { status: 'unavailable' }
  | { status: 'failed'; reason: string };

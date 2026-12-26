/**
 * What the chat list is told about where a chat works: enough to show it under its project, mark a
 * chat that works on its own branch, and list a fork under the chat it came from.
 */
export interface ChatPlaceInfo {
  /** The project folder (the repository, for a chat in its own worktree; the folder on the machine, for a remote chat). */
  folder?: string;
  /** The machine's name, for a chat that works on another machine. */
  machine?: string;
  /** The chat works in a worktree of its own, on its own branch. */
  worktree?: boolean;
  /** The chat this one was forked from, or that started it as a nested chat. */
  parent?: string;
  /** Started by `parent` as a nested chat (not a fork). */
  nested?: boolean;
  /** A group the user put the chat in, shown as a heading within its project. */
  group?: string;
}

/** By chat name. A chat that is not listed has no known project. */
export type ChatPlaces = Record<string, ChatPlaceInfo>;

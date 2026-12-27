import type { SectionId } from '../components/settings/SettingsPage.js';

/** App-level actions any component or shortcut can trigger without prop drilling. */
export type AppCommand =
  | { type: 'open-settings'; section?: SectionId }
  | { type: 'toggle-chats' }
  | { type: 'open-palette' }
  | { type: 'prefill-composer'; text: string }
  /** Open Side Chat with `text` in its box (a quoted reply); nothing is sent. */
  | { type: 'ask-in-side-chat'; text: string }
  | { type: 'start-voice-call' }
  | { type: 'toggle-crew' }
  /** Open a new chat of the current kind with this prompt in the composer (not sent). */
  | { type: 'start-task'; prompt: string; worktree: boolean }
  /** Open the timeline of the current Code chat. */
  | { type: 'open-timeline' }
  /** Open the model race dialog (Code chats). */
  | { type: 'open-race' }
  /** Open the issue picker (Code chats). */
  | { type: 'open-issues' }
  /** Open the Changes pane (what this chat changed, with line comments). */
  /** Open the Changes view; with `file` it opens on that file (a finding's file). */
  | { type: 'open-changes'; file?: string }
  /** Open the browser pane of the current chat (it shows the page the agent is using). */
  | { type: 'open-browser' }
  /** Show a pane in the dock beside the chat (Code and Cowork chats), or bring it to the front. */
  | { type: 'open-pane'; pane: 'browser' | 'plan' | 'tasks' | 'tests' | 'terminal' | 'files' | 'changes' | 'timeline' | 'subagent' | 'project' | 'explorer' | 'context' | 'schedule' | 'sidechat' | 'deliverables' }
  /** Open the Artifacts / Deliverables preview pane in Chat mode. */
  | { type: 'open-artifacts' }
  /** Open or close the panel beside the chat (what it holds is kept). */
  | { type: 'toggle-panel' }
  /** Record a skill by doing a task while narrating it. */
  | { type: 'open-skill-recorder' }
  /** Open Flex Pilot: it does a task on this computer while you watch. */
  | { type: 'open-flex-pilot' }
  /** Open the saved approval rules and the specialist branches of this chat's project. */
  | { type: 'open-housekeeping' }
  /** The open chat's pull request was created or its Auto-fix switch changed: views of it read it again. */
  | { type: 'pull-request-changed' }
  /** A successful PR lookup updated the saved icon of this chat. */
  | { type: 'chat-pull-request-changed'; sessionName: string }
  /** Open the notes the agent keeps for this chat's project. */
  | { type: 'open-memory' }
  /** Open the saved remote machines (SSH, WSL). */
  | { type: 'open-remote' }
  /** Open the log watches on the saved machines and their alerts (Server mode). */
  | { type: 'open-log-watches' }
  /** Show the chat's worktree (or its project folder) in the file manager. */
  | { type: 'reveal-folder' }
  /** Close every pane of this chat's dock (and the windows panes were popped out into). */
  | { type: 'reset-layout' }
  /** Make a saved chat the open one, as choosing it in the chat list does. An unknown name does nothing. */
  | { type: 'open-chat'; chat: string }
  /** Show another chat beside the open one (read only); `chat` picks which. */
  | { type: 'show-chat-beside'; chat?: string };

const bus = new EventTarget();
const EVENT = 'flexcrew:command';

export function dispatchAppCommand(command: AppCommand): void {
  bus.dispatchEvent(new CustomEvent<AppCommand>(EVENT, { detail: command }));
}

export function subscribeAppCommands(handler: (command: AppCommand) => void): () => void {
  const listener = (event: Event) => handler((event as CustomEvent<AppCommand>).detail);
  bus.addEventListener(EVENT, listener);
  return () => bus.removeEventListener(EVENT, listener);
}

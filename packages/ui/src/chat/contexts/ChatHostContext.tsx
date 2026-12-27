import { createContext, useContext, type ComponentType, type ReactNode, type RefObject } from 'react';
import type { PullRequestLinkInfo } from '../lib/pullRequestLinks.js';
import type { ChatCard } from '@flexcrew/core/services/cards/chatCards.js';

/**
 * Capabilities a host (desktop, web) can give the shared chat components. Every one is optional:
 * a host that offers none still renders a complete, read-only transcript, so the components never
 * reach for `window.*`, Electron or a server API themselves.
 */
export interface ChatHostApi {
  /** Opens a file mentioned in a diff. Without it, diff headers are not clickable. */
  openFile?: (filePath: string) => void;
  /** Renders a ```mermaid block. Without it, the source is shown as a code block. */
  renderMermaid?: (source: string) => ReactNode;
  /**
   * Runs one shell command line where this host runs the user's commands (its terminal) and
   * resolves once the command has started; rejects with a reason the user can read. Called only
   * from the user's click on Run. Without it, command blocks offer Copy only.
   */
  runCommand?: (command: string) => Promise<void>;
  /**
   * Draws a chat card (a ```flexcrew-card block, see core `services/cards/chatCards.ts`). Return
   * null for a type or data this host does not accept; the block is then shown as code. Card data
   * comes from message text, so it is untrusted: validate it and never let a card grant anything.
   */
  renderCard?: (card: ChatCard) => ReactNode | null;
  /**
   * What the host knows about a pull request link (its state and title), so the chip can show
   * them. Without it, or for a pull request the host does not know, the chip shows the name only.
   */
  pullRequestLink?: (href: string) => PullRequestLinkInfo | null;
  /** Friendly name for a `provider:model` id shown on assistant replies. */
  modelLabel?: (model: string) => string;
  /** Resolves a stored image attachment to a data URL for preview. */
  readAttachmentPreview?: (storedPath: string) => Promise<string | null>;
  /**
   * Extra buttons for the host under assistant replies (for example "Use in main chat", "Fork").
   * Gets the reply's text, and the id of your first message after the reply when there is one (a
   * fork copies the chat up to that message; absent means the reply is where the chat ends).
   */
  ReplyAction?: ComponentType<{ text: string; nextUserMessageId?: string }>;
  /**
   * Drawn inside the error card of a failed turn, for an action the host can offer for that error
   * (the desktop opens its model settings when the error points there). Renders nothing for other errors.
   */
  ErrorAction?: ComponentType<{ error: string }>;
  /** "Read aloud" button shown under assistant replies. */
  ReadAloudButton?: ComponentType<{ text: string }>;
  /** Mounted beside an assistant reply to highlight the sentence being read aloud. */
  ReadAloudHighlight?: ComponentType<{ targetRef: RefObject<HTMLElement | null>; text: string }>;
}

const ChatHostContext = createContext<ChatHostApi>({});

export function ChatHostProvider({ value, children }: { value: ChatHostApi; children: ReactNode }) {
  return <ChatHostContext.Provider value={value}>{children}</ChatHostContext.Provider>;
}

export function useChatHost(): ChatHostApi {
  return useContext(ChatHostContext);
}

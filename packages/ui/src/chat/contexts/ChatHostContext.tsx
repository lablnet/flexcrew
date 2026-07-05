import { createContext, useContext, type ComponentType, type ReactNode, type RefObject } from 'react';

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
  /** Friendly name for a `provider:model` id shown on assistant replies. */
  modelLabel?: (model: string) => string;
  /** Resolves a stored image attachment to a data URL for preview. */
  readAttachmentPreview?: (storedPath: string) => Promise<string | null>;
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

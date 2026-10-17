import { useEffect, type ComponentProps } from 'react';
import { SideChatPanel } from '../sideChat/SideChatPanel.js';

export type SideChatContent = Omit<ComponentProps<typeof SideChatPanel>, 'docked' | 'onClose'>;

/** Side chat as a tab of the panel beside the chat. Opening the tab starts (or shows) the side chat. */
export function SideChatPane({ content, onClose }: { content: SideChatContent; onClose: () => void }) {
  const { chat } = content;
  // The tab can be restored with the layout when no side chat tab exists yet: start one.
  useEffect(() => { chat.show(); }, []);
  return <SideChatPanel {...content} docked onClose={onClose} />;
}

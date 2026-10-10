import { useCallback, useMemo, type ReactNode } from 'react';
import type { ChatMessage, ToolOutputItem } from '@flexcrew/client/types/chat.js';
import type { SubagentEntry } from '@flexcrew/core/types/subagent.js';
import { SubagentToolCard } from '../components/chat/SubagentToolCard.js';
import { linkSubagentCards, subagentRow } from '../lib/subagents.js';
import { useOpenSubagent } from './useOpenSubagent.js';

/**
 * Draws this turn's "Spawn subagent" cards as live specialist cards: what the specialist is doing
 * now, and a click that opens it beside the chat. Any other tool result is left to the standard block.
 */
export function useSubagentCards(messages: ChatMessage[], subagents: SubagentEntry[]): (item: ToolOutputItem) => ReactNode | null {
  const links = useMemo(() => linkSubagentCards(messages, subagents), [messages, subagents]);
  const open = useOpenSubagent();
  return useCallback((item: ToolOutputItem) => {
    const entry = item.activityId ? links.get(item.activityId) : undefined;
    return entry ? <SubagentToolCard row={subagentRow(entry)} onOpen={() => open(entry.id)} /> : null;
  }, [links, open]);
}

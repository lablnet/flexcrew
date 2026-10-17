import { useEffect, useRef, useState } from 'react';
import type { MessageAttachment } from '@flexcrew/core/types/attachment.js';
import type { ChatMessage } from '../../../shared/types/chat.js';

interface SideChatAnchor {
  scope: string;
  sessionName: string;
  projectRoot: string;
}

export interface SideChatTab {
  id: string;
  title: string;
  messages: ChatMessage[];
  busy: boolean;
  stream: string;
  error: string | null;
}

function deriveTabTitle(messages: ChatMessage[]): string {
  const firstUserMsg = messages.find(m => m.role === 'user');
  if (!firstUserMsg || !firstUserMsg.content) return 'New Chat';
  const text = typeof firstUserMsg.content === 'string'
    ? firstUserMsg.content.trim()
    : String(firstUserMsg.content).trim();
  const singleLine = text.split('\n')[0] ?? '';
  return singleLine.length > 24 ? singleLine.slice(0, 24) + '…' : singleLine || 'New Chat';
}

function createNewTab(): SideChatTab {
  return {
    id: crypto.randomUUID(),
    title: 'New Chat',
    messages: [],
    busy: false,
    stream: '',
    error: null,
  };
}

/** Manage multiple side chat tabs independently of the primary transcript. */
export function useSideChat(anchor: SideChatAnchor | null) {
  const [tabs, setTabs] = useState<SideChatTab[]>([]);
  const [activeTabId, setActiveTabId] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const scopeRef = useRef<string | null>(anchor?.scope ?? null);
  const tabsRef = useRef<SideChatTab[]>(tabs);
  tabsRef.current = tabs;
  const activeTabIdRef = useRef<string | null>(activeTabId);
  activeTabIdRef.current = activeTabId;

  const scope = anchor?.scope;

  useEffect(() => window.agentApi.onSideChatUpdate(event => {
    setTabs(prev => prev.map(tab => {
      if (tab.id !== event.id) return tab;
      if (event.type === 'stream') {
        return { ...tab, stream: event.text };
      }
      const updatedMessages = [...tab.messages, event.message];
      return {
        ...tab,
        messages: updatedMessages,
        title: tab.title === 'New Chat' ? deriveTabTitle(updatedMessages) : tab.title,
      };
    }));
  }), []);

  useEffect(() => {
    if (scopeRef.current !== scope) {
      // Discard all current tabs in background
      for (const tab of tabsRef.current) {
        void window.agentApi.discardSideChat(tab.id);
      }
      scopeRef.current = scope ?? null;
      setTabs([]);
      setActiveTabId(null);
      setOpen(false);
    }
  }, [scope]);

  function toggle() {
    if (!anchor) return;
    if (tabs.length === 0) {
      const initial = createNewTab();
      setTabs([initial]);
      setActiveTabId(initial.id);
      setOpen(true);
      return;
    }
    setOpen(value => !value);
  }

  /** Make sure there is a tab and show the side chat (a panel tab that was opened or restored). */
  function show() {
    if (!anchor) return;
    if (tabsRef.current.length === 0) {
      const initial = createNewTab();
      setTabs([initial]);
      setActiveTabId(initial.id);
    }
    setOpen(true);
  }

  function addTab() {
    if (!anchor) return;
    const nextTab = createNewTab();
    setTabs(prev => [...prev, nextTab]);
    setActiveTabId(nextTab.id);
    setOpen(true);
  }

  function selectTab(id: string) {
    setActiveTabId(id);
  }

  function closeTab(id: string) {
    void window.agentApi.discardSideChat(id);
    setTabs(prev => {
      const nextTabs = prev.filter(t => t.id !== id);
      if (activeTabIdRef.current === id) {
        if (nextTabs.length > 0) {
          const removedIdx = prev.findIndex(t => t.id === id);
          const nextIdx = Math.min(removedIdx, nextTabs.length - 1);
          setActiveTabId(nextTabs[nextIdx].id);
        } else {
          setActiveTabId(null);
          setOpen(false);
        }
      }
      return nextTabs;
    });
  }

  async function send(text: string, attachments?: MessageAttachment[]): Promise<boolean> {
    const currentId = activeTabIdRef.current;
    if (!anchor || !currentId || (!text.trim() && !attachments?.length)) return false;
    const tab = tabsRef.current.find(t => t.id === currentId);
    if (!tab || tab.busy) return false;

    setTabs(prev => prev.map(t => t.id === currentId ? { ...t, busy: true, error: null } : t));

    try {
      await window.agentApi.sendSideChat({
        id: currentId,
        sessionName: anchor.sessionName,
        projectRoot: anchor.projectRoot,
        text,
        attachments: attachments?.length ? attachments : undefined,
      });
      return true;
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : String(failure);
      const cleanMsg = message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
      setTabs(prev => prev.map(t => t.id === currentId ? { ...t, error: cleanMsg } : t));
      return false;
    } finally {
      setTabs(prev => prev.map(t => t.id === currentId ? { ...t, busy: false, stream: '' } : t));
    }
  }

  function reset() {
    const currentId = activeTabIdRef.current;
    if (!currentId) return;
    const tab = tabsRef.current.find(t => t.id === currentId);
    if (!tab || tab.busy) return;

    void window.agentApi.discardSideChat(currentId);
    const newId = crypto.randomUUID();
    setTabs(prev => prev.map(t => t.id === currentId ? {
      ...t,
      id: newId,
      title: 'New Chat',
      messages: [],
      error: null,
      stream: '',
    } : t));
    setActiveTabId(newId);
  }

  const activeTab = tabs.find(t => t.id === activeTabId) ?? null;
  const anyBusy = tabs.some(t => t.busy);

  return {
    id: activeTab?.id,
    open: tabs.length > 0 && open,
    busy: activeTab?.busy ?? false,
    anyBusy,
    stream: activeTab?.stream ?? '',
    error: activeTab?.error ?? null,
    messages: activeTab?.messages ?? [],
    tabs,
    activeTabId,
    toggle,
    show,
    addTab,
    selectTab,
    closeTab,
    send,
    reset,
    close: () => setOpen(false),
    stop: () => {
      if (activeTabIdRef.current) {
        void window.agentApi.stopSideChat(activeTabIdRef.current);
      }
    },
  };
}

import { useState, useEffect, useCallback, useRef, useMemo, useSyncExternalStore } from 'react';
import { chatsPanelOpen } from '../lib/uiState.js';
import { sessionModeForName } from '@flexcrew/core/utils/sessionNames.js';
import type { MainView } from '../../../shared/types/workspace.js';
import type { MessageAttachment } from '../../../shared/types.js';
import type { AgentMode } from '@flexcrew/core/types/agent.js';
import { type AgentTab, isAgentTab, isDedicatedPage, resolveActiveTab } from '../lib/navigation.js';

interface UseAppNavigationOptions {
  agentMode?: AgentMode;
  switchSession: (name: string) => Promise<unknown>;
  newSession: (mode?: AgentMode) => Promise<unknown>;
  sendMessage: (
    text: string,
    tab?: 'chat' | 'cowork' | 'code' | 'design' | 'diagram' | 'datahub',
    attachments?: MessageAttachment[]
  ) => Promise<unknown>;
  setMode: (mode: AgentMode) => Promise<unknown>;
  clearViewingScheduleRun: () => Promise<unknown>;
}

export function useAppNavigation({
  agentMode,
  switchSession,
  newSession,
  sendMessage,
  setMode,
}: UseAppNavigationOptions) {
  const [mainView, setMainView] = useState<MainView>('cowork');
  const [agentTab, setAgentTab] = useState<AgentTab>('cowork');
  const sessionSidebarOpen = useSyncExternalStore(chatsPanelOpen.subscribe, chatsPanelOpen.get);
  const setSessionSidebarOpen = chatsPanelOpen.set;
  const mainViewRef = useRef(mainView);
  mainViewRef.current = mainView;

  const activeTab = useMemo(() => resolveActiveTab(mainView, agentTab), [mainView, agentTab]);

  const isDesignPage = mainView === 'design';
  const isDiagramPage = mainView === 'diagram';
  const isDatahubPage = mainView === 'datahub' && agentMode === 'datahub';
  const dedicatedPage = isDedicatedPage(mainView);

  useEffect(() => {
    if (!agentMode) return;
    const current = mainViewRef.current;
    if (current === 'projects' || current === 'schedule' || current === 'finance') return;

    if (agentMode === 'finance') {
      setMainView('finance');
      return;
    }
    if (agentMode === 'design') {
      if (current !== 'design') setMainView('design');
      return;
    }
    if (agentMode === 'diagram') {
      if (current !== 'diagram') setMainView('diagram');
      return;
    }
    if (agentMode === 'datahub') {
      if (current !== 'datahub') setMainView('datahub');
      return;
    }
    const expected: AgentTab =
      agentMode === 'cowork' ? 'cowork' : agentMode === 'chat' ? 'chat' : 'code';
    setAgentTab(expected);
    if (current !== expected) setMainView(expected);
  }, [agentMode]);

  const changeTab = useCallback(
    (tab: AgentTab) => {
      setAgentTab(tab);
      setMainView(tab);
      if (tab === 'cowork') void setMode('cowork');
      else if (tab === 'chat') void setMode('chat');
      else void setMode('build');
    },
    [setMode]
  );

  const openDesign = useCallback(() => {
    setMainView('design');
    void setMode('design');
  }, [setMode]);

  const openDiagram = useCallback(() => {
    setMainView('diagram');
    void setMode('diagram');
  }, [setMode]);

  const openDatahub = useCallback(() => {
    setMainView('datahub');
    void setMode('datahub');
  }, [setMode]);

  const openFinance = useCallback(() => {
    setMainView('finance');
    void setMode('finance');
  }, [setMode]);

  const navigateToPage = useCallback((view: 'projects' | 'schedule') => {
    setMainView(view);
  }, []);

  const selectSession = useCallback(
    (name: string) => {
      const mode = sessionModeForName(name);
      if (mode === 'finance') {
        setMainView('finance');
      } else if (mode === 'design') {
        setMainView('design');
      } else if (mode === 'diagram') {
        setMainView('diagram');
      } else if (mode === 'datahub') {
        setMainView('datahub');
      } else {
        const tab: AgentTab = mode === 'build' ? 'code' : (mode as AgentTab);
        setAgentTab(tab);
        setMainView(tab);
      }
      void switchSession(name);
    },
    [switchSession]
  );

  const createSession = useCallback(() => {
    if (mainView === 'finance') {
      void newSession('finance');
      return;
    }
    if (mainView === 'design') {
      void newSession('design');
      return;
    }
    if (mainView === 'diagram') {
      void newSession('diagram');
      return;
    }
    if (mainView === 'datahub') {
      void newSession('datahub');
      return;
    }

    const tab: AgentTab = isAgentTab(mainView) ? mainView : agentTab;
    const mode = tab === 'code' ? 'build' : tab;

    if (mainView === 'projects' || mainView === 'schedule') {
      setMainView(tab);
      setAgentTab(tab);
    }

    void newSession(mode);
  }, [mainView, agentTab, newSession]);

  const send = useCallback(
    (text: string, attachments?: MessageAttachment[]) => {
      if (mainView === 'design') {
        void sendMessage(text, 'design', attachments);
        return;
      }
      if (mainView === 'diagram') {
        void sendMessage(text, 'diagram', attachments);
        return;
      }
      if (mainView === 'datahub') {
        void sendMessage(text, 'datahub', attachments);
        return;
      }
      const tab: AgentTab = isAgentTab(mainView) ? mainView : 'cowork';
      void sendMessage(text, tab, attachments);
    },
    [sendMessage, mainView]
  );

  const collapseSessionSidebar = useCallback(() => setSessionSidebarOpen(false), []);
  const expandSessionSidebar = useCallback(() => setSessionSidebarOpen(true), []);

  return {
    mainView,
    setMainView,
    agentTab,
    activeTab,
    isDesignPage,
    isDiagramPage,
    isDatahubPage,
    dedicatedPage,
    sessionSidebarOpen,
    collapseSessionSidebar,
    expandSessionSidebar,
    changeTab,
    openDesign,
    openDiagram,
    openDatahub,
    openFinance,
    navigateToPage,
    selectSession,
    createSession,
    send,
  };
}

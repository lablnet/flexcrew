import { useState, useEffect, useCallback, useRef, useMemo } from 'react';
import { sessionModeForName } from '@agentbuild/core/utils/sessionNames.js';
import type { MainView } from '../../../shared/types/workspace.js';
import type { MessageAttachment } from '../../../shared/types.js';
import type { AgentMode } from '@agentbuild/core/types/agent.js';
import {
  type AgentTab,
  isAgentTab,
  isDedicatedPage,
  resolveActiveTab,
} from '../lib/navigation.js';

interface UseAppNavigationOptions {
  agentMode?: AgentMode;
  switchSession: (name: string) => Promise<unknown>;
  newSession: (mode?: AgentMode) => Promise<unknown>;
  sendMessage: (
    text: string,
    tab?: 'chat' | 'cowork' | 'code' | 'design',
    attachments?: MessageAttachment[],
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
  clearViewingScheduleRun,
}: UseAppNavigationOptions) {
  const [mainView, setMainView] = useState<MainView>('cowork');
  const [agentTab, setAgentTab] = useState<AgentTab>('cowork');
  const [sessionSidebarOpen, setSessionSidebarOpen] = useState(true);
  const mainViewRef = useRef(mainView);
  mainViewRef.current = mainView;

  const activeTab = useMemo(
    () => resolveActiveTab(mainView, agentTab),
    [mainView, agentTab],
  );

  const isDesignPage = mainView === 'design';
  const dedicatedPage = isDedicatedPage(mainView);

  useEffect(() => {
    if (!agentMode) return;
    const current = mainViewRef.current;
    if (current === 'projects' || current === 'schedule') return;

    if (agentMode === 'design') {
      if (current !== 'design') setMainView('design');
      return;
    }
    const expected: AgentTab =
      agentMode === 'cowork' ? 'cowork' : agentMode === 'chat' ? 'chat' : 'code';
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
    [setMode],
  );

  const openDesign = useCallback(() => {
    setMainView('design');
    void setMode('design');
  }, [setMode]);

  const navigateToPage = useCallback((view: 'projects' | 'schedule') => {
    setMainView(view);
  }, []);

  const selectSession = useCallback(
    (name: string) => {
      const mode = sessionModeForName(name);
      if (mode === 'design') {
        setMainView('design');
      } else {
        const tab: AgentTab = mode === 'build' ? 'code' : (mode as AgentTab);
        setAgentTab(tab);
        setMainView(tab);
      }
      void switchSession(name);
    },
    [switchSession],
  );

  const createSession = useCallback(() => {
    if (mainView === 'design') {
      void clearViewingScheduleRun();
      void newSession('design');
      return;
    }

    const tab: AgentTab = isAgentTab(mainView) ? mainView : agentTab;
    const mode = tab === 'code' ? 'build' : tab;

    if (mainView === 'projects' || mainView === 'schedule') {
      setMainView(tab);
      setAgentTab(tab);
    }

    void clearViewingScheduleRun();
    void newSession(mode);
  }, [mainView, agentTab, newSession, clearViewingScheduleRun]);

  const send = useCallback(
    (text: string, attachments?: MessageAttachment[]) => {
      if (mainView === 'design') {
        void sendMessage(text, 'design', attachments);
        return;
      }
      const tab: AgentTab = isAgentTab(mainView) ? mainView : 'cowork';
      void sendMessage(text, tab, attachments);
    },
    [sendMessage, mainView],
  );

  const collapseSessionSidebar = useCallback(() => setSessionSidebarOpen(false), []);
  const expandSessionSidebar = useCallback(() => setSessionSidebarOpen(true), []);

  return {
    mainView,
    setMainView,
    agentTab,
    activeTab,
    isDesignPage,
    dedicatedPage,
    sessionSidebarOpen,
    collapseSessionSidebar,
    expandSessionSidebar,
    changeTab,
    openDesign,
    navigateToPage,
    selectSession,
    createSession,
    send,
  };
}
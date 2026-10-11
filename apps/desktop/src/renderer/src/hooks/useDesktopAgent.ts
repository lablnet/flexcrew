import { joinLiveItems, mergeLiveMessages } from '../lib/liveMessages.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { requestDesktopStartup, withStartupDeadline } from '../lib/startup.js';
import type { SessionMeta } from '@flexcrew/core/types/session.js';
import type { ApprovalChoice } from '@flexcrew/core/types/core.js';
import type { CoworkProject } from '@flexcrew/core/types/cowork.js';
import type { PermissionMode } from '@flexcrew/core/types/agent.js';
import type {
  ChatMessage,
  DesktopAgentState,
  ScheduleInput,
  SkillInfo,
  SlashCommandInfo,
} from '../../../shared/types/index.js';
import type { PendingApproval } from '../../../shared/types/approval.js';
import type { SendMessageResult } from '../../../shared/types/api.js';
import type { SendOutcome } from '@flexcrew/ui';
import type { ActiveTab } from '../lib/navigation.js';
import type { PendingQA } from '../../../shared/types/qa.js';
import { pruneChatState } from '../lib/layout/chatStateCleanup.js';
import {
  ensureWorkspaceForTab,
  pickAndApplyWorkspace,
  type WorkspaceTab,
} from '../lib/workspacePicker.js';

export type { PendingApproval } from '../../../shared/types/approval.js';

export function useDesktopAgent() {
  const [state, setState] = useState<DesktopAgentState | null>(null);
  const [sessions, setSessions] = useState<SessionMeta[]>([]);
  const [processing, setProcessing] = useState(false);
  const [status, setStatus] = useState('');
  const [streamText, setStreamText] = useState('');
  const [liveMessages, setLiveMessages] = useState<ChatMessage[]>([]);
  const [pendingApproval, setPendingApproval] = useState<PendingApproval | null>(null);
  const [pendingQA, setPendingQA] = useState<PendingQA | null>(null);
  /** The chat whose state is on screen, to notice when another chat is opened. */
  const shownSession = useRef<string | undefined>(undefined);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const startupAttempt = useRef(0);
  const [commands, setCommands] = useState<SlashCommandInfo[]>([]);
  const [skills, setSkills] = useState<SkillInfo[]>([]);
  const skillRequest = useRef(0);
  const prunedChatState = useRef(false);
  const [pickingWorkspace, setPickingWorkspace] = useState(false);

  // A chat that is working was just opened: take what its turn has shown so far (once; later items
  // arrive as events). It runs after the state is in place, so a reset that came with the switch does not undo it.
  const liveTurn = state?.liveTurn;
  useEffect(() => {
    if (!liveTurn) return;
    setLiveMessages(current => joinLiveItems(liveTurn.items, current));
    if (liveTurn.streaming) setStreamText(text => text || liveTurn.streaming);
  }, [liveTurn]);

  const displayMessages = useMemo(
    () => mergeLiveMessages(state?.messages ?? [], liveMessages),
    [state?.messages, liveMessages],
  );

  const refreshSessions = useCallback(async () => {
    const list = await window.agentApi.listSessions();
    setSessions(list);
    // Once per run, with the full list: what the dock remembered about chats that no longer exist is dropped.
    if (!prunedChatState.current && list.length > 0) {
      prunedChatState.current = true;
      pruneChatState(list.map(chat => chat.name));
    }
  }, []);

  const refreshCommands = useCallback(async () => {
    const list = await window.agentApi.listCommands();
    setCommands(list);
  }, []);

  const refreshSkills = useCallback(async () => {
    const request = ++skillRequest.current;
    const list = await window.agentApi.listSkills();
    if (request === skillRequest.current) setSkills(list);
  }, []);

  useEffect(() => {
    skillRequest.current++;
    setSkills(state?.skills ?? []);
  }, [state?.skills]);

  const init = useCallback(
    async (projectRoot?: string, initialMode?: 'build' | 'chat' | 'cowork' | 'design') => {
      const attempt = ++startupAttempt.current;
      setReady(false);
      setError(null);
      try {
        let s = await requestDesktopStartup(projectRoot);
        if (initialMode && s.agentMode !== initialMode) {
          s = await withStartupDeadline(window.agentApi.setMode(initialMode));
        }
        if (startupAttempt.current !== attempt) return;
        setState(s);
        setLiveMessages([]);
        setError(null);
        setReady(true);
        // Catalog refreshes are optional UI data; they must not hold the whole window on its splash screen.
        void Promise.allSettled([refreshSessions(), refreshCommands(), refreshSkills()]);
      } catch (e: unknown) {
        const message = e instanceof Error ? e.message : String(e);
        if (startupAttempt.current === attempt) setError(message || 'Failed to start agent');
      } finally {
        if (startupAttempt.current === attempt) setReady(true);
      }
    },
    [refreshSessions, refreshCommands, refreshSkills]
  );

  const switchSession = useCallback(
    async (name: string) => {
      const s = await window.agentApi.switchSession(name);
      setState(s);
      setStreamText('');
      setLiveMessages([]);
      await refreshSessions();
    },
    [refreshSessions]
  );

  const newSession = useCallback(
    async (mode?: import('@flexcrew/core/types/agent.js').AgentMode, options?: { keepWorkspace?: boolean }) => {
      setError(null);
      setPendingApproval(null);
      setPendingQA(null);
      try {
        const s = await window.agentApi.newSession(mode, options);
        setState(s);
        setStreamText('');
        setLiveMessages([]);
        setProcessing(false);
        setStatus('');
        await refreshSessions();
      } catch (error) {
        setError(error instanceof Error ? error.message : 'Failed to create a new task');
      }
    },
    [refreshSessions]
  );

  /** Show a chat the host just started on a machine; throws the host's message when it could not start one. */
  const openStartedChat = useCallback(async (start: () => Promise<DesktopAgentState | null>) => {
    setError(null);
    const next = await start();
    if (!next) throw new Error('The chat could not be started.');
    setState(next);
    setStreamText('');
    setLiveMessages([]);
    setProcessing(false);
    setStatus('');
    await refreshSessions();
  }, [refreshSessions]);

  /** Start a Code chat in a folder on a saved machine. */
  const startRemoteChat = useCallback((id: string, folder: string) => openStartedChat(() => window.agentApi.startRemoteChat(id, folder)), [openStartedChat]);

  /** Start a Server chat on a saved machine. */
  const startServerChat = useCallback((id: string) => openStartedChat(() => window.agentApi.startServerChat(id)), [openStartedChat]);

  const pickWorkspaceForTab = useCallback(
    async (tab: WorkspaceTab) => {
      setError(null);
      setPickingWorkspace(true);
      try {
        const next = await pickAndApplyWorkspace(tab);
        if (next) {
          skillRequest.current++;
          setSkills(next.skills ?? []);
          setState(next);
          setLiveMessages([]);
          await refreshSessions();
        }
        return next;
      } catch (e: unknown) {
        const message = e instanceof Error ? e.message : String(e);
        setError(message || 'Failed to pick workspace folder');
        return null;
      } finally {
        setPickingWorkspace(false);
      }
    },
    [refreshSessions]
  );

  const pickCodeFolder = useCallback(() => pickWorkspaceForTab('code'), [pickWorkspaceForTab]);
  const pickDesignFolder = useCallback(() => pickWorkspaceForTab('design'), [pickWorkspaceForTab]);
  const pickDiagramFolder = useCallback(() => pickWorkspaceForTab('diagram'), [pickWorkspaceForTab]);
  const pickCoworkFolder = useCallback(() => pickWorkspaceForTab('cowork'), [pickWorkspaceForTab]);

  const sendMessage = useCallback(
    async (
      text: string,
      activeTab?: ActiveTab,
      attachments?: import('../../../shared/types.js').MessageAttachment[]
    ): Promise<SendOutcome> => {
      // Chat, DataHub, Diagram and Server chats need no local folder (a Server chat works on its machine).
      if (activeTab && activeTab !== 'chat' && activeTab !== 'datahub' && activeTab !== 'diagram' && activeTab !== 'server') {
        const next = await ensureWorkspaceForTab(state, activeTab);
        if (!next) return 'not-started';
        setState(next);
      }

      setError(null);
      setStreamText('');
      setProcessing(true);
      let result: SendMessageResult;
      try {
        result = await window.agentApi.sendMessage(text, undefined, attachments, state?.sessionName);
      } catch (failure) {
        // The host refused the request outright (e.g. an attachment from another chat):
        // nothing is running, so the composer must not stay locked.
        setProcessing(false);
        throw failure;
      }
      const next = result.state;
      if (next) {
        setState(next);
        if (!next.processing) setProcessing(false);
      } else {
        setProcessing(false);
      }
      await refreshSessions();
      if (result.started) return 'started';
      // Written for a chat that is not open now: keep it and hold it, never send it to this one.
      if (result.staleChat) return 'not-started';
      // Every slot is taken: keep the message and offer it again until one frees.
      if (result.waitingForSlot) return 'busy';
      // Refused while another turn (voice, schedule, one still winding down) holds the agent.
      return next?.processing ? 'busy' : 'not-started';
    },
    [refreshSessions, state]
  );

  const interrupt = useCallback(async () => {
    await window.agentApi.interrupt(state?.sessionName);
  }, [state?.sessionName]);

  const approve = useCallback(
    (choice: ApprovalChoice) => {
      if (!pendingApproval) return;
      window.agentApi.approve(pendingApproval.id, choice);
      setPendingApproval(null);
    },
    [pendingApproval]
  );

  const pickProject = useCallback(async () => {
    const next = await window.agentApi.pickProject();
    if (next) {
      setState(next);
      setLiveMessages([]);
      await refreshSessions();
    }
  }, [refreshSessions]);

  const setMode = useCallback(
    async (mode: import('@flexcrew/core/types/agent.js').AgentMode) => {
      const s = await window.agentApi.setMode(mode);
      setState(s);
      setStreamText('');
      setLiveMessages([]);
      await refreshSessions();
    },
    [refreshSessions]
  );

  const connectFolders = useCallback(async () => {
    setError(null);
    try {
      const s = await window.agentApi.pickConnectedFolders();
      if (s) {
        setState(s);
        setLiveMessages([]);
        await refreshSessions();
      }
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      setError(message || 'Failed to add cowork folders');
    }
  }, [refreshSessions]);

  const removeCoworkFolder = useCallback(
    async (folderPath: string) => {
      try {
        setError(null);
        const s = await window.agentApi.removeCoworkFolder(folderPath);
        setState(s);
        setLiveMessages([]);
        await refreshSessions();
      } catch (e: unknown) {
        const message = e instanceof Error ? e.message : String(e);
        setError(message);
      }
    },
    [refreshSessions]
  );

  const setCoworkPrimaryFolder = useCallback(
    async (folderPath: string) => {
      try {
        setError(null);
        const s = await window.agentApi.setCoworkPrimaryFolder(folderPath);
        setState(s);
        setLiveMessages([]);
        await refreshSessions();
      } catch (e: unknown) {
        const message = e instanceof Error ? e.message : String(e);
        setError(message);
      }
    },
    [refreshSessions]
  );

  const selectCoworkProject = useCallback(
    async (id: string) => {
      const s = await window.agentApi.selectCoworkProject(id);
      setState(s);
      setStreamText('');
      setLiveMessages([]);
      await refreshSessions();
    },
    [refreshSessions]
  );

  const createCoworkProject = useCallback(
    async (
      name?: string,
      options?: {
        description?: string;
        instructions?: string;
        workDir?: string;
        source?: 'scratch' | 'import' | 'existing';
      }
    ) => {
      const projectName = name ?? `Project ${new Date().toISOString().slice(0, 10)}`;
      const s = await window.agentApi.createCoworkProject(projectName, options);
      setState(s);
      setStreamText('');
      setLiveMessages([]);
      await refreshSessions();
    },
    [refreshSessions]
  );

  const updateCoworkProject = useCallback(
    async (project: CoworkProject) => {
      const s = await window.agentApi.updateCoworkProject(project);
      setState(s);
      await refreshSessions();
    },
    [refreshSessions]
  );

  const deleteCoworkProject = useCallback(
    async (id: string) => {
      const s = await window.agentApi.deleteCoworkProject(id);
      setState(s);
      await refreshSessions();
    },
    [refreshSessions]
  );

  const importCoworkFromChat = useCallback(
    async (sessionName?: string) => {
      const s = await window.agentApi.importCoworkFromChat(sessionName);
      setState(s);
      setStreamText('');
      setLiveMessages([]);
      await refreshSessions();
    },
    [refreshSessions]
  );

  const setPermissionMode = useCallback(async (mode: PermissionMode) => {
    const s = await window.agentApi.setPermissionMode(mode, state?.sessionName);
    setState(s);
  }, [state?.sessionName]);

  const saveSchedule = useCallback(async (input: ScheduleInput) => {
    const s = await window.agentApi.saveSchedule(input);
    setState(s);
  }, []);

  const deleteSchedule = useCallback(async (id: string) => {
    const s = await window.agentApi.deleteSchedule(id);
    setState(s);
  }, []);

  const runSchedule = useCallback(async (id: string) => {
    setError(null);
    try {
      const s = await window.agentApi.runSchedule(id);
      setState(s);
      return s;
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : String(e);
      setError(message);
      throw e;
    }
  }, []);

  const getScheduleRuns = useCallback(async (scheduleId: string) => {
    return window.agentApi.getScheduleRuns(scheduleId);
  }, []);

  const viewScheduleRun = useCallback(async (runId: string) => {
    setError(null);
    const s = await window.agentApi.viewScheduleRun(runId);
    setState(s);
    if (!s.processing) {
      setStreamText('');
      setLiveMessages([]);
    }
    return s;
  }, []);

  const clearViewingScheduleRun = useCallback(async () => {
    const s = await window.agentApi.clearViewingScheduleRun();
    if (s) setState(s);
  }, []);

  useEffect(() => {
    void init();

    const unsubs = [
      window.agentApi.onSessionTitleChanged(() => { void refreshSessions(); }),
      window.agentApi.onState((next) => {
        skillRequest.current++;
        setSkills(next.skills ?? []);
        // Another chat is now open: what was live in the previous one (its dialog, its stream,
        // its error) belongs to that chat. A chat that is still working shows them again itself.
        if (shownSession.current !== undefined && shownSession.current !== next.sessionName) {
          setLiveMessages([]);
          setStreamText('');
          setPendingApproval(null);
          setPendingQA(null);
          setError(null);
          setProcessing(!!next.processing);
        }
        shownSession.current = next.sessionName;
        setState(next);
        setReady(true);
        if (!next.processing) setLiveMessages([]);
      }),
      window.agentApi.onTurnStart(() => {
        setLiveMessages([]);
        setStreamText('');
        setError(null);
      }),
      window.agentApi.onAppendMessage((msg) => {
        setLiveMessages((prev) => [...prev, msg]);
      }),
      window.agentApi.onTurnEnd(() => {
        setLiveMessages([]);
        setStreamText('');
        setPendingApproval(null);
        setPendingQA(null);
        void refreshSessions();
      }),
      window.agentApi.onProcessing(({ processing: p, status: s }) => {
        setProcessing(p);
        if (s) setStatus(s);
        if (!p) setStreamText('');
      }),
      window.agentApi.onStreamStart(() => setStreamText('')),
      window.agentApi.onStreamToken(({ full }) => setStreamText(full)),
      window.agentApi.onStreamEnd(() => setStreamText('')),
      window.agentApi.onApprovalNeeded((data) => setPendingApproval(data)),
      window.agentApi.onQANeeded((data) => setPendingQA(data)),
      window.agentApi.onError(({ message }) => setError(message)),
      window.agentApi.onCanvasUpdated(({ designDocument }) => {
        setState((prev) =>
          prev ? { ...prev, designDocument: designDocument ?? undefined } : prev
        );
      }),
      window.agentApi.onDiagramUpdated(({ diagramDocument }) => {
        setState((prev) => (prev ? { ...prev, diagramDocument: diagramDocument ?? undefined } : prev));
      }),
    ];

    return () => unsubs.forEach((u) => u());
  }, [init]);

  // Hydrate missing diagram workbook defensively if Diagram mode became active without one.
  useEffect(() => {
    if (state?.agentMode !== 'diagram' || state.diagramDocument) return;
    let cancelled = false;
    void window.agentApi.getDiagramDocument().then((doc) => {
      if (cancelled || !doc) return;
      setState((prev) =>
        prev && prev.agentMode === 'diagram' && (!doc.sessionName || prev.sessionName === doc.sessionName)
          ? { ...prev, diagramDocument: doc }
          : prev
      );
    });
    return () => {
      cancelled = true;
    };
  }, [state?.agentMode, state?.sessionName, state?.diagramDocument]);

  const submitQA = useCallback(
    (answers: Record<string, string>) => {
      if (!pendingQA) return;
      window.agentApi.submitQA(pendingQA.id, answers);
      setPendingQA(null);
    },
    [pendingQA]
  );

  const cancelQA = useCallback(() => {
    if (!pendingQA) return;
    window.agentApi.cancelQA(pendingQA.id);
    setPendingQA(null);
  }, [pendingQA]);

  const patchDesignCanvas = useCallback(
    async (patch: import('@flexcrew/core/types/design.js').DesignCanvasPatch) => {
      const doc = await window.agentApi.patchDesignCanvas(patch);
      if (doc) {
        setState((prev) => (prev ? { ...prev, designDocument: doc } : prev));
      }
      return doc;
    },
    []
  );

  const patchDiagramDocument = useCallback(
    async (patch: import('@flexcrew/core/types/diagram.js').DiagramCanvasPatch) => {
      const doc = await window.agentApi.patchDiagramDocument(patch);
      if (doc) {
        setState((prev) =>
          prev && (!doc.sessionName || prev.sessionName === doc.sessionName)
            ? { ...prev, diagramDocument: doc }
            : prev,
        );
      }
      return doc;
    },
    [],
  );

  const restoreDiagramRevision = useCallback(
    async (pageId: string | undefined, revisionId: string) => {
      const doc = await window.agentApi.restoreDiagramRevision(pageId, revisionId);
      if (doc) {
        setState((prev) =>
          prev && (!doc.sessionName || prev.sessionName === doc.sessionName)
            ? { ...prev, diagramDocument: doc }
            : prev,
        );
      }
      return doc;
    },
    [],
  );

  return {
    state,
    sessions,
    displayMessages,
    processing,
    status,
    streamText,
    pendingApproval,
    pendingQA,
    error,
    ready,
    retryInit: init,
    commands,
    skills,
    refreshSkills,
    switchSession,
    newSession,
    startRemoteChat,
    startServerChat,
    sendMessage,
    interrupt,
    approve,
    submitQA,
    cancelQA,
    pickProject,
    setMode,
    connectFolders,
    pickWorkspaceForTab,
    pickingWorkspace,
    pickCoworkFolder,
    removeCoworkFolder,
    setCoworkPrimaryFolder,
    pickCodeFolder,
    pickDesignFolder,
    pickDiagramFolder,
    selectCoworkProject,
    createCoworkProject,
    updateCoworkProject,
    deleteCoworkProject,
    importCoworkFromChat,
    setPermissionMode,
    saveSchedule,
    deleteSchedule,
    runSchedule,
    getScheduleRuns,
    viewScheduleRun,
    clearViewingScheduleRun,
    refreshSessions,
    patchDesignCanvas,
    patchDiagramDocument,
    restoreDiagramRevision,
  };
}

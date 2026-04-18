import { useCallback, useEffect, useState } from 'react';
import type { SessionMeta } from '@agentbuild/core/types/session.js';
import type { ApprovalChoice, DesktopAgentState } from '../../../shared/types.js';

export interface PendingApproval {
  id: string;
  type: string;
  details: string;
}

export function useDesktopAgent() {
  const [state, setState] = useState<DesktopAgentState | null>(null);
  const [sessions, setSessions] = useState<SessionMeta[]>([]);
  const [processing, setProcessing] = useState(false);
  const [status, setStatus] = useState('');
  const [streamText, setStreamText] = useState('');
  const [toolActivity, setToolActivity] = useState<string | null>(null);
  const [pendingApproval, setPendingApproval] = useState<PendingApproval | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  const refreshSessions = useCallback(async () => {
    const list = await window.agentApi.listSessions();
    setSessions(list);
  }, []);

  const init = useCallback(async (projectRoot?: string) => {
    const s = await window.agentApi.init(projectRoot);
    setState(s);
    await refreshSessions();
    setReady(true);
  }, [refreshSessions]);

  const switchSession = useCallback(async (name: string) => {
    const s = await window.agentApi.switchSession(name);
    setState(s);
    setStreamText('');
    setToolActivity(null);
    await refreshSessions();
  }, [refreshSessions]);

  const newSession = useCallback(async () => {
    const s = await window.agentApi.newSession();
    setState(s);
    setStreamText('');
    setToolActivity(null);
    await refreshSessions();
  }, [refreshSessions]);

  const sendMessage = useCallback(async (text: string) => {
    setError(null);
    setStreamText('');
    await window.agentApi.sendMessage(text);
    await refreshSessions();
  }, [refreshSessions]);

  const interrupt = useCallback(async () => {
    await window.agentApi.interrupt();
  }, []);

  const approve = useCallback((choice: ApprovalChoice) => {
    if (!pendingApproval) return;
    window.agentApi.approve(pendingApproval.id, choice);
    setPendingApproval(null);
  }, [pendingApproval]);

  const pickProject = useCallback(async () => {
    const root = await window.agentApi.pickProject();
    if (root) await init(root);
  }, [init]);

  useEffect(() => {
    void init();

    const unsubs = [
      window.agentApi.onState(setState),
      window.agentApi.onProcessing(({ processing: p, status: s }) => {
        setProcessing(p);
        if (s) setStatus(s);
        if (!p) {
          setStreamText('');
          setToolActivity(null);
        }
      }),
      window.agentApi.onStreamStart(() => setStreamText('')),
      window.agentApi.onStreamToken(({ full }) => setStreamText(full)),
      window.agentApi.onStreamEnd(() => setStreamText('')),
      window.agentApi.onToolStart(({ action, target }) => {
        setToolActivity(`${action}${target ? ` · ${target}` : ''}`);
      }),
      window.agentApi.onApprovalNeeded((data) => setPendingApproval(data)),
      window.agentApi.onError(({ message }) => setError(message)),
    ];

    return () => unsubs.forEach((u) => u());
  }, [init]);

  return {
    state,
    sessions,
    processing,
    status,
    streamText,
    toolActivity,
    pendingApproval,
    error,
    ready,
    switchSession,
    newSession,
    sendMessage,
    interrupt,
    approve,
    pickProject,
    refreshSessions,
  };
}
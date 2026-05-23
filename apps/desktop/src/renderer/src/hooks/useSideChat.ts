import { useEffect, useRef, useState } from 'react';
import type { ChatMessage } from '../../../shared/types/chat.js';

interface SideChatAnchor {
  scope: string;
  sessionName: string;
  projectRoot: string;
}

interface Draft {
  id: string;
  scope: string;
  messages: ChatMessage[];
}

/** Manage the visible draft independently of the primary transcript and its stream. */
export function useSideChat(anchor: SideChatAnchor | null) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [stream, setStream] = useState('');
  const [error, setError] = useState<string | null>(null);
  const active = useRef<string | null>(null);
  const pending = useRef(false);
  const scope = anchor?.scope;

  useEffect(() => window.agentApi.onSideChatUpdate(event => {
    if (event.id !== active.current) return;
    if (event.type === 'stream') setStream(event.text);
    else setDraft(value => value?.id === event.id
      ? { ...value, messages: [...value.messages, event.message] }
      : value);
  }), []);

  useEffect(() => {
    setDraft(null);
    setOpen(false);
    setError(null);
    setStream('');
    return () => {
      const id = active.current;
      active.current = null;
      if (id) void window.agentApi.discardSideChat(id);
    };
  }, [scope]);

  function toggle() {
    if (!anchor) return;
    if (draft?.scope === anchor.scope && draft.id === active.current) {
      setOpen(value => !value);
      return;
    }
    active.current = crypto.randomUUID();
    setDraft({ id: active.current, scope: anchor.scope, messages: [] });
    setError(null);
    setStream('');
    setOpen(true);
  }

  async function send(text: string): Promise<boolean> {
    if (!anchor || !draft || draft.id !== active.current || pending.current || !text.trim()) return false;
    const { id } = draft;
    pending.current = true;
    setBusy(true);
    setError(null);
    try {
      await window.agentApi.sendSideChat({ id, sessionName: anchor.sessionName, projectRoot: anchor.projectRoot, text });
      return true;
    } catch (failure) {
      if (active.current === id) {
        const message = failure instanceof Error ? failure.message : String(failure);
        setError(message.replace(/^Error invoking remote method '[^']+': (?:Error: )?/, ''));
      }
      return false;
    } finally {
      pending.current = false;
      setBusy(false);
      setStream('');
    }
  }

  function reset() {
    if (!draft || pending.current) return;
    void window.agentApi.discardSideChat(draft.id);
    active.current = crypto.randomUUID();
    setDraft({ ...draft, id: active.current, messages: [] });
    setError(null);
    setStream('');
  }

  const current = draft?.scope === scope ? draft : null;
  return {
    id: current?.id, open: !!current && open, busy, stream, error,
    messages: current?.messages ?? [], toggle, send, reset,
    close: () => setOpen(false),
    stop: () => { if (active.current) void window.agentApi.stopSideChat(active.current); },
  };
}

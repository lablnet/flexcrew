import { useState } from 'react';
import type { ChatMessage } from '@flexcrew/client/types/chat.js';
import type { MessageBranchingApi } from '../contexts/MessageBranchingContext.js';
import { canEditMessage, canSendEdit, validateEditedText } from '../lib/messageEditing.js';

/**
 * State and actions for one of your own messages: editing it (inline) and switching between its
 * versions. Failures are returned as text for the UI to show; nothing here throws.
 */
export function useUserMessageControls(message: ChatMessage, branching: MessageBranchingApi | null) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(message.content);
  const [error, setError] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [switching, setSwitching] = useState(false);

  const canEdit = !!branching && canEditMessage(message, { available: true, busy: branching.busy });
  const canSend = canSendEdit(message.content, draft) && !sending && !branching?.busy;
  // Explain why Send is unavailable only when the text itself is the problem (not while it is unchanged).
  const draftProblem = draft === message.content ? null : validateEditedText(draft);

  const startEdit = () => {
    if (!canEdit) return;
    setDraft(message.content);
    setError(null);
    setEditing(true);
  };
  const cancelEdit = () => { if (sending) return; setEditing(false); setError(null); };

  const submitEdit = async () => {
    if (!branching || !message.sourceId || !canSend) return;
    setSending(true);
    setError(null);
    // Resolves when the whole answer has finished; by then this message has normally been replaced
    // (and this component unmounted), so only a failure needs handling here.
    const failure = await branching.edit(message.sourceId, draft.trim());
    setSending(false);
    if (failure) setError(failure); else setEditing(false);
  };

  const switchTo = async (index: number) => {
    if (!branching || !message.branch || switching) return;
    setError(null);
    setSwitching(true);
    try {
      const failure = await branching.switchVersion(message.branch.forkId, index);
      if (failure) setError(failure);
    } finally {
      setSwitching(false);
    }
  };

  return {
    editing, draft, setDraft, error: error ?? draftProblem, sending, canSend, canEdit,
    startEdit, cancelEdit, submitEdit, switchTo,
    /** Version controls are shown for messages that have edited versions, while editing is available. */
    showVersions: !!branching && !!message.branch,
    versionsDisabled: !branching || branching.busy || switching,
  };
}

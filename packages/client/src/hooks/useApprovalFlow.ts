import { useState, useCallback, useEffect, useRef } from 'react';
import { setGlobalApprovalHandler } from '@flexcrew/core/services/agent/approval.js';
import {
  applyApprovalChoice,
  createApprovalSessionState,
  shouldAutoApprove,
} from '@flexcrew/core/services/agent/approvalChoice.js';
import { AgentConfig, ApprovalChoice } from '@flexcrew/core/types/core.js';
import { PendingApproval } from '../types/approval.js';

export function useApprovalFlow(
  config: AgentConfig,
  appendHistory: (block: string) => void
) {
  const [queue, setQueue] = useState<PendingApproval[]>([]);
  const pendingApproval = queue[0] ?? null;
  const sessionRef = useRef(createApprovalSessionState());

  useEffect(() => {
    setGlobalApprovalHandler(async (toolType, details) => {
      if (shouldAutoApprove(toolType, config, sessionRef.current)) {
        return [true, 'auto-approved', false];
      }

      return new Promise<[boolean, string, boolean]>((resolve) => {
        setQueue((prev) => [...prev, { type: toolType, details, resolve }]);
      });
    });
    return () => {
      setGlobalApprovalHandler(null);
    };
  }, [config]);

  const handleApprovalConfirm = useCallback((choice: ApprovalChoice) => {
    if (!pendingApproval) return;

    const [approved, , autoApprove] = applyApprovalChoice(
      choice,
      pendingApproval.type as import('@flexcrew/core/types/core.js').ApprovalType,
      pendingApproval.details,
      config,
      sessionRef.current,
      config.projectRoot
    );

    const statusText = approved
      ? (autoApprove ? '[green]APPROVED & AUTO-APPROVED[/green]' : '[green]APPROVED[/green]')
      : '[red]DENIED[/red]';

    let actionLabel = pendingApproval.type;
    if (actionLabel === 'file_write') actionLabel = 'Create/Overwrite File';
    else if (actionLabel === 'file_edit') actionLabel = 'Edit File';
    else if (actionLabel === 'file_delete') actionLabel = 'Delete File/Folder';
    else if (actionLabel === 'dir_create') actionLabel = 'Create Directory';
    else if (actionLabel === 'path_move') actionLabel = 'Move File/Folder';
    else if (actionLabel === 'shell') actionLabel = 'Shell Command';

    const details = pendingApproval.details;
    const summary = details.length > 400 ? details.slice(0, 400) + '…' : details;
    appendHistory(`◆ ${actionLabel} ${statusText}\n  [dim]${summary}[/dim]\n`);

    pendingApproval.resolve([approved, approved ? 'approved by user' : 'denied by user', autoApprove]);
    setQueue((prev) => prev.slice(1));
  }, [pendingApproval, config, appendHistory]);

  return { pendingApproval, handleApprovalConfirm };
}
import { useState, useCallback, useEffect } from 'react';
import { setGlobalApprovalHandler } from '@agentbuild/core/services/approval.js';
import { AgentConfig, ApprovalChoice } from '@agentbuild/core/types/core.js';
import { PendingApproval } from '../types.js';

export function useApprovalFlow(
  config: AgentConfig,
  appendHistory: (block: string) => void
) {
  const [pendingApproval, setPendingApproval] = useState<PendingApproval | null>(null);

  useEffect(() => {
    setGlobalApprovalHandler(async (toolType, details) => {
      if (toolType === 'shell') {
        if (config.autoApproveShell) {
          return [true, 'auto-approved', false];
        }
      } else if (config.autoApproveEdits) {
        return [true, 'auto-approved', false];
      }

      return new Promise<[boolean, string, boolean]>((resolve) => {
        setPendingApproval({ type: toolType, details, resolve });
      });
    });
  }, [config]);

  const handleApprovalConfirm = useCallback((choice: ApprovalChoice) => {
    if (!pendingApproval) return;

    const approved = choice !== 'deny';
    const autoApprove = choice === 'always';

    if (autoApprove) {
      if (pendingApproval.type === 'shell') {
        config.autoApproveShell = true;
      } else {
        config.autoApproveEdits = true;
      }
    }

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

    appendHistory(`◆ ${actionLabel} ${statusText}\n  [dim]${pendingApproval.details}[/dim]\n`);

    pendingApproval.resolve([approved, approved ? 'approved by user' : 'denied by user', autoApprove]);
    setPendingApproval(null);
  }, [pendingApproval, config, appendHistory]);

  return { pendingApproval, handleApprovalConfirm };
}
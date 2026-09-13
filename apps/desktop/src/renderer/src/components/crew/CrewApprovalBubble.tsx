import { ExternalLink, ShieldAlert } from 'lucide-react';
import { moreApprovalsText } from '@flexcrew/core/services/crew/index.js';
import type { useCrewCompanion } from '../../hooks/useCrewCompanion.js';

interface CrewApprovalBubbleProps {
  approval: ReturnType<typeof useCrewCompanion>['approval'];
  onHover: () => void;
  onOpenMain: () => void;
  /** Approvals waiting besides this one (in any chat); they are answered in the app. */
  more?: number;
}

/**
 * Approval card above the Crew. Safe approvals (host-flagged `crewCanAnswer`) get "Allow once" and
 * "Deny"; everything else points the user to the full approval dialog in the main window.
 */
export function CrewApprovalBubble({ approval, onHover, onOpenMain, more = 0 }: CrewApprovalBubbleProps) {
  const pending = approval.approval;
  if (!pending) return null;
  return (
    <div
      role="alertdialog"
      aria-label="Approval needed"
      onMouseEnter={onHover}
      className="mb-2 flex w-full max-w-[252px] flex-col gap-2 rounded-2xl border border-amber-400/40 bg-surface-elevated/95 px-3 py-2.5 text-xs text-amber-300 shadow-xl backdrop-blur-md"
    >
      <div className="flex items-start gap-2">
        <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" />
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-amber-300">Needs your approval · {approval.typeLabel}</div>
          {pending.chat && <div className="mt-0.5 truncate text-[11px] text-subtle" title={pending.chat}>In “{pending.chat}”</div>}
          <p className="mt-1 mb-0 max-h-24 overflow-y-auto whitespace-pre-wrap break-words text-[11px] leading-relaxed text-white">
            {pending.details}
          </p>
        </div>
      </div>

      {approval.canAnswer ? (
        <div className="flex items-center justify-end gap-1.5">
          <button
            type="button"
            onClick={approval.deny}
            disabled={approval.denyDisabled}
            className="rounded-lg border border-white/15 bg-white/[0.06] px-2.5 py-1 text-xs text-white hover:bg-red-500/25 disabled:opacity-40 cursor-pointer"
          >
            Deny
          </button>
          <button
            type="button"
            onClick={approval.allowOnce}
            disabled={approval.allowDisabled}
            className="rounded-lg border-0 bg-brand px-2.5 py-1 text-xs font-medium text-brand-on hover:bg-brand-light disabled:opacity-40 cursor-pointer"
          >
            {approval.busy ? 'Working…' : 'Allow once'}
          </button>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-subtle">This needs a closer look.</span>
          <button
            type="button"
            onClick={onOpenMain}
            className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.08] px-2.5 py-1 text-xs text-white hover:bg-white/[0.14] cursor-pointer"
          >
            <ExternalLink className="h-3 w-3" />
            Open FlexCrew
          </button>
        </div>
      )}

      {moreApprovalsText(more) && (
        <div className="flex items-center justify-between gap-2 border-t border-white/10 pt-2">
          <span className="text-[11px] text-subtle">{moreApprovalsText(more)}</span>
          <button type="button" onClick={onOpenMain} className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/[0.08] px-2 py-0.5 text-[11px] text-white hover:bg-white/[0.14] cursor-pointer">
            <ExternalLink className="h-3 w-3" />Open
          </button>
        </div>
      )}

      {approval.error && (
        <p role="alert" className="m-0 text-[11px] text-red-300">
          {approval.error}
        </p>
      )}
    </div>
  );
}

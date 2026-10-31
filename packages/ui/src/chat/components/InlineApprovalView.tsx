import { Shield } from 'lucide-react';
import { Button } from '@lablnet/ui';

export interface InlineApprovalViewProps {
  id: string;
  title?: string;
  subtitle: string;
  details: string;
  compact?: boolean;
  alwaysLabel?: string;
  onDeny: () => void;
  onAllowOnce: () => void;
  onAllowAlways?: () => void;
}

/** Host-agnostic inline approval card matching desktop's InlineApprovalCard design. */
export function InlineApprovalView({
  id,
  title = 'Approval needed',
  subtitle,
  details,
  compact = false,
  alwaysLabel,
  onDeny,
  onAllowOnce,
  onAllowAlways,
}: InlineApprovalViewProps) {
  return (
    <div
      tabIndex={-1}
      role="group"
      aria-labelledby={`approval-${id}`}
      onKeyDown={(e) => { if (e.key === 'Escape') { e.preventDefault(); onDeny(); } }}
      data-testid="inline-approval"
      className={`${compact ? 'my-2 p-2.5' : 'my-3 p-3.5'} rounded-xl border border-amber-400/30 bg-amber-400/[0.06] text-left outline-none focus-visible:ring-2 focus-visible:ring-amber-400/50`}
    >
      <div className="flex items-start gap-2.5">
        <Shield className="mt-0.5 h-4 w-4 shrink-0 text-amber-300" aria-hidden="true" />
        <div className="min-w-0 flex-1">
          <p id={`approval-${id}`} className="m-0 text-sm font-medium text-white">{title}</p>
          <p className="m-0 mt-0.5 text-xs text-subtle">{subtitle}</p>
        </div>
      </div>
      <pre className="m-0 mt-2.5 max-h-60 select-text overflow-y-auto whitespace-pre-wrap break-words rounded-lg border border-white/[0.08] bg-surface-code p-3 font-mono text-xs leading-relaxed text-white">
        {details}
      </pre>
      <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
        <Button variant="outline" size="sm" onClick={onDeny}>Deny</Button>
        {onAllowAlways && alwaysLabel && (
          <Button variant="secondary" size="sm" onClick={onAllowAlways}>{alwaysLabel}</Button>
        )}
        <Button variant="primary" size="sm" onClick={onAllowOnce}>Allow once</Button>
      </div>
    </div>
  );
}

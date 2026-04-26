import { Clock, X } from 'lucide-react';
import { formatHistoryTime } from '../../lib/scheduleFormat.js';

interface ScheduleRunBannerProps {
  scheduleName: string;
  startedAt: string;
  processing: boolean;
  onDismiss: () => void;
}

export function ScheduleRunBanner({
  scheduleName,
  startedAt,
  processing,
  onDismiss,
}: ScheduleRunBannerProps) {
  return (
    <div className="shrink-0 flex items-center justify-between gap-3 border-b border-[#6366f1]/20 bg-[#6366f1]/10 px-4 py-2">
      <div className="flex items-center gap-2 min-w-0 text-xs text-[#c7d2fe]">
        <Clock className="h-3.5 w-3.5 shrink-0" />
        <span className="truncate">
          {processing ? 'Live run' : 'Viewing run'} of{' '}
          <strong className="font-medium text-white">{scheduleName}</strong>
          {' '}from {formatHistoryTime(startedAt)}
        </span>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="shrink-0 p-1 rounded-md hover:bg-white/[0.08] text-muted-foreground hover:text-white bg-transparent border-0 cursor-pointer"
        title="Dismiss"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
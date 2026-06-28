import { X } from 'lucide-react';

interface CallNoticeToastProps {
  notice: string;
  onDismiss: () => void;
}

/** Small status toast shown after a call closes (e.g. why it could not start). */
export function CallNoticeToast({ notice, onDismiss }: CallNoticeToastProps) {
  return (
    <div
      role="status"
      className="fixed bottom-5 right-5 z-40 flex max-w-sm items-center gap-3 rounded-2xl border border-white/15 bg-surface-elevated/95 px-4 py-2.5 text-xs text-white shadow-2xl"
    >
      <span>{notice}</span>
      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notice"
        className="grid h-6 w-6 shrink-0 place-items-center rounded-lg border-0 bg-transparent text-subtle hover:text-white cursor-pointer"
      >
        <X className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

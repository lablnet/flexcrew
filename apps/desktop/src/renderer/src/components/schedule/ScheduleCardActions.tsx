import { Loader2, Pencil, Play, Trash2 } from 'lucide-react';

interface Props {
  name: string;
  running: boolean;
  disabled?: boolean;
  onRun(): void;
  onEdit(): void;
  onDelete(): void;
}
/** Keep schedule card actions consistent and prevent action clicks from opening the card itself. */
export function ScheduleCardActions({
  name,
  running,
  disabled = false,
  onRun,
  onEdit,
  onDelete,
}: Props) {
  return (
    <div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition">
      <button
        type="button"
        title="Run now"
        aria-label={`Run schedule ${name}`}
        disabled={running || disabled}
        onClick={(event) => {
          event.stopPropagation();
          onRun();
        }}
        className="p-1.5 rounded-lg hover:bg-brand/15 text-brand-lighter hover:text-brand-lightest bg-transparent border-0 cursor-pointer disabled:opacity-50"
      >
        {running ? <Loader2 className="h-4 w-4 animate-spin" /> : <Play className="h-4 w-4" />}
      </button>
      <button
        type="button"
        title="Edit"
        aria-label={`Edit schedule ${name}`}
        disabled={disabled}
        onClick={(event) => {
          event.stopPropagation();
          onEdit();
        }}
        className="p-1.5 rounded-lg hover:bg-white/[0.08] text-muted-foreground hover:text-white bg-transparent border-0 cursor-pointer disabled:opacity-50"
      >
        <Pencil className="h-4 w-4" />
      </button>
      <button
        type="button"
        title="Delete"
        aria-label={`Delete schedule ${name}`}
        disabled={disabled}
        onClick={(event) => {
          event.stopPropagation();
          onDelete();
        }}
        className="p-1.5 rounded-lg hover:bg-red-500/10 text-muted-foreground hover:text-red-400 bg-transparent border-0 cursor-pointer disabled:opacity-50"
      >
        <Trash2 className="h-4 w-4" />
      </button>
    </div>
  );
}

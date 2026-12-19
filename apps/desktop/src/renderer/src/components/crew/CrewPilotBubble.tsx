import { ExternalLink, MousePointer2, Square } from 'lucide-react';

interface CrewPilotBubbleProps {
  pilot: { status: string; waiting: boolean };
  onHover: () => void;
  onOpen: () => void;
  onStop: () => void;
}

/**
 * What Flex Pilot is doing, above the Crew, with Stop always within reach. A Flex Pilot question is
 * never answered here: the bubble only opens the Flex Pilot bar, where the question is shown in full.
 */
export function CrewPilotBubble({ pilot, onHover, onOpen, onStop }: CrewPilotBubbleProps) {
  return (
    <div
      role="status"
      aria-label="Flex Pilot"
      onMouseEnter={onHover}
      className={`mb-2 flex w-full max-w-[252px] items-center gap-2 rounded-2xl border bg-surface-elevated/95 px-3 py-2 text-[11px] shadow-xl backdrop-blur-md ${pilot.waiting ? 'border-amber-400/40 text-amber-300' : 'border-brand/40 text-white'}`}
    >
      <MousePointer2 className="h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0 flex-1 truncate" title={pilot.status}>{pilot.status}</span>
      {pilot.waiting && (
        <button type="button" onClick={onOpen} title="Answer in the Flex Pilot bar" aria-label="Answer in the Flex Pilot bar"
          className="grid h-6 w-6 shrink-0 place-items-center rounded-lg border-0 bg-white/[0.06] text-subtle hover:bg-white/[0.12] hover:text-white cursor-pointer">
          <ExternalLink className="h-3 w-3" />
        </button>
      )}
      <button type="button" onClick={onStop} title="Stop Flex Pilot" aria-label="Stop Flex Pilot"
        className="grid h-6 w-6 shrink-0 place-items-center rounded-lg border-0 bg-red-500/20 text-red-300 hover:bg-red-500/30 cursor-pointer">
        <Square className="h-2.5 w-2.5 fill-current" />
      </button>
    </div>
  );
}

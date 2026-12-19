import type { FlexPilotQuestion as Question } from '../../lib/flexPilot.js';
import { useCountdown } from '../../hooks/useCountdown.js';

interface FlexPilotQuestionProps {
  question: Question;
  onAnswer: (approved: boolean) => void;
  /** The pointer or focus came onto the question (true) or left it (false). */
  onHold: (holding: boolean) => void;
  buttonClass: string;
  primaryClass: string;
}

/**
 * One question Flex Pilot asks before a step. A risky step counts down and is cancelled when the
 * time runs out; pointing at the card or moving focus into it stops the countdown. Markup only.
 */
export function FlexPilotQuestion({ question, onAnswer, onHold, buttonClass, primaryClass }: FlexPilotQuestionProps) {
  const left = useCountdown(question);
  return (
    <div
      role="alertdialog"
      aria-label="Flex Pilot asks"
      onMouseEnter={() => onHold(true)}
      onMouseLeave={() => onHold(false)}
      onFocus={() => onHold(true)}
      onBlur={(event) => { if (!event.currentTarget.contains(event.relatedTarget as Node | null)) onHold(false); }}
      className="flex flex-col gap-2 rounded-lg border border-amber-400/30 bg-amber-400/[0.06] p-2.5"
    >
      <p className="m-0 break-words text-xs font-medium text-white">{question.summary}</p>
      <p className="m-0 break-words text-[11px] text-subtle">{question.reason}</p>
      {left && (
        <div className="flex flex-col gap-1">
          <p aria-live="polite" className="m-0 text-[11px] text-amber-300">
            {question.held ? 'Paused while you read' : `Cancelled in ${left.seconds} s unless you say yes`}
          </p>
          <div role="progressbar" aria-label="Time left" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(left.fraction * 100)} className="h-1 overflow-hidden rounded-full bg-white/10">
            <div className="h-full rounded-full bg-amber-400 transition-[width] duration-200 ease-linear" style={{ width: `${left.fraction * 100}%` }} />
          </div>
        </div>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => onAnswer(false)} className={buttonClass}>{left ? 'Cancel' : 'No'}</button>
        <button type="button" onClick={() => onAnswer(true)} className={primaryClass}>{left ? 'Do it' : 'Yes, go ahead'}</button>
      </div>
    </div>
  );
}

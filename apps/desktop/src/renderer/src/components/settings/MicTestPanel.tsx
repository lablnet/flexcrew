import { Mic, Square } from 'lucide-react';
import { Button, cn } from '@lablnet/ui';
import { useMicTest } from '../../hooks/useMicTest.js';

const TONE = { info: 'text-subtle', ok: 'text-emerald-300', warn: 'text-amber-300' } as const;

/** "Test microphone": live level bar plus what FlexCrew heard. State lives in `useMicTest`. */
export function MicTestPanel({ deviceId, disabled }: { deviceId: string; disabled?: boolean }) {
  const test = useMicTest(deviceId);
  return (
    <div className="space-y-2.5">
      <div className="flex items-center gap-3">
        {test.running ? (
          <Button variant="secondary" size="sm" onClick={test.stop}>
            <Square className="mr-1.5 h-3.5 w-3.5 fill-current" />Stop
          </Button>
        ) : (
          <Button variant="secondary" size="sm" disabled={disabled} onClick={test.start}>
            <Mic className="mr-1.5 h-3.5 w-3.5" />Test microphone
          </Button>
        )}
        <div
          role="meter"
          aria-label="Microphone level"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={test.levelPercent}
          className="h-2 min-w-0 flex-1 overflow-hidden rounded-full bg-white/10"
        >
          <div
            className={cn('h-full rounded-full bg-brand transition-[width] duration-75', !test.running && 'opacity-40')}
            style={{ width: `${test.levelPercent}%` }}
          />
        </div>
      </div>
      <p role="status" aria-live="polite" className={cn('m-0 text-xs leading-relaxed', TONE[test.message.tone])}>
        {test.message.text}
      </p>
    </div>
  );
}

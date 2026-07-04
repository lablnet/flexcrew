import { Button } from '@lablnet/ui';
import { useShortcutRecorder } from '../../hooks/useShortcutRecorder.js';

interface ShortcutFieldProps {
  id: string;
  value: string;
  onChange: (accelerator: string) => void;
  requireModifier?: boolean;
  /** Allow turning the shortcut off (empty value). */
  clearable?: boolean;
  disabled?: boolean;
}

/** Shows a keyboard shortcut as key caps with a "Change" button that records the next key combination. */
export function ShortcutField({ id, value, onChange, requireModifier, clearable, disabled }: ShortcutFieldProps) {
  const rec = useShortcutRecorder({ value, onChange, requireModifier });

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-2">
        <div
          id={id}
          aria-live="polite"
          className="flex min-h-9 min-w-40 items-center gap-1 rounded-xl border border-white/10 bg-surface-input px-3 py-1.5"
        >
          {rec.recording ? (
            <span className="text-xs text-brand-lighter">Press the keys you want…</span>
          ) : rec.keyCaps.length > 0 ? (
            rec.keyCaps.map((cap, i) => (
              <kbd key={`${cap}-${i}`} className="rounded-md border border-white/15 bg-white/[0.06] px-1.5 py-0.5 font-sans text-xs text-white">
                {cap}
              </kbd>
            ))
          ) : (
            <span className="text-xs text-subtle">Off</span>
          )}
        </div>
        {rec.recording ? (
          <Button variant="ghost" size="sm" onClick={rec.cancel}>Cancel</Button>
        ) : (
          <Button variant="secondary" size="sm" disabled={disabled} onClick={rec.start}>Change</Button>
        )}
        {clearable && !rec.recording && value && (
          <Button variant="ghost" size="sm" disabled={disabled} onClick={rec.clear}>Turn off</Button>
        )}
      </div>
      {rec.hint && <p role="alert" className="m-0 text-[11px] text-amber-300">{rec.hint}</p>}
    </div>
  );
}

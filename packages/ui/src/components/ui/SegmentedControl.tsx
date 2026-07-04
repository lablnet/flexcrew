import { cn } from '@lablnet/ui';
import { useRadioGroupKeys } from '../../hooks/useRadioGroupKeys.js';

interface SegmentedControlProps<T extends string> {
  value: T;
  options: ReadonlyArray<readonly [T, string]>;
  onChange: (value: T) => void;
  /** Accessible name for the group. */
  label: string;
  className?: string;
}

/** Compact radio-style switch for a small, fixed set of choices. Arrow keys move the selection. */
export function SegmentedControl<T extends string>({ value, options, onChange, label, className }: SegmentedControlProps<T>) {
  const keys = useRadioGroupKeys(options.map(([id]) => id), value, onChange);
  return (
    <div role="radiogroup" aria-label={label} onKeyDown={keys.onKeyDown} className={cn('flex rounded-lg bg-white/[0.05] p-0.5', className)}>
      {options.map(([id, text]) => (
        <button key={id} ref={keys.register(id)} type="button" role="radio" aria-checked={value === id} tabIndex={keys.tabIndexFor(id)} onClick={() => onChange(id)}
          className={cn('cursor-pointer rounded-md border-0 px-3 py-1.5 text-xs font-medium transition',
            value === id ? 'bg-surface-hover text-white shadow-sm' : 'bg-transparent text-subtle hover:text-white')}>
          {text}
        </button>
      ))}
    </div>
  );
}

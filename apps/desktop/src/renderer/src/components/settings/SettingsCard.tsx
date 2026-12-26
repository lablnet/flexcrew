import type { ComponentType, ReactNode } from 'react';
import { Save } from 'lucide-react';
import { Button, cn } from '@lablnet/ui';

/** Page heading used by the simplified settings pages. */
export function SettingsPageHeader({ icon: Icon, title, children }: {
  icon: ComponentType<{ className?: string }>;
  title: string;
  children: ReactNode;
}) {
  return (
    <div className="flex items-start gap-4">
      <div className="rounded-2xl bg-brand/10 p-3 ring-1 ring-brand/20">
        <Icon className="h-6 w-6 text-brand-lighter" />
      </div>
      <div>
        <h2 className="m-0 text-xl font-semibold text-white">{title}</h2>
        <div className="mt-2 text-sm leading-relaxed text-muted-foreground">{children}</div>
      </div>
    </div>
  );
}

/** A titled group of related settings with a short plain-language explanation. */
export function SettingsCard({ icon: Icon, title, description, action, children }: {
  icon?: ComponentType<{ className?: string }>;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02] divide-y divide-white/[0.06]">
      <div className="flex flex-wrap items-start justify-between gap-3 p-5">
        <div className="flex min-w-0 items-start gap-3">
          {Icon && <Icon className="mt-0.5 h-5 w-5 shrink-0 text-brand-lighter" />}
          <div className="min-w-0">
            <h3 className="m-0 text-sm font-semibold text-white">{title}</h3>
            {description && <p className="mt-1 mb-0 text-xs leading-relaxed text-muted-foreground">{description}</p>}
          </div>
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}

/** One setting: label + explanation on the left, the control on the right (stacks on narrow widths). */
export function SettingsRow({ label, description, htmlFor, children, stacked }: {
  label: string;
  description?: ReactNode;
  htmlFor?: string;
  children: ReactNode;
  /** Put the control under the text (for wide controls such as selects). */
  stacked?: boolean;
}) {
  return (
    <div className={cn('gap-4 p-5', stacked ? 'space-y-3' : 'flex flex-wrap items-center justify-between')}>
      {/* A 14rem basis (not 0) lets a wide control wrap under the text instead of squeezing it to nothing. */}
      <div className={cn('min-w-0', !stacked && 'max-w-md flex-[1_1_14rem]')}>
        <label htmlFor={htmlFor} className="text-sm font-medium text-white">{label}</label>
        {description && <p className="mt-1 mb-0 text-xs leading-relaxed text-muted-foreground">{description}</p>}
      </div>
      <div className={cn(!stacked && 'shrink-0')}>{children}</div>
    </div>
  );
}

/** Radio-style cards: each option shows its name and a one-line explanation. */
export function ChoiceCards<T extends string>({ name, value, options, disabled, onChange }: {
  name: string;
  value: T;
  options: ReadonlyArray<{ value: T; label: string; description: string; unavailableReason?: string }>;
  disabled?: boolean;
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={name} className="grid gap-2">
      {options.map((option) => {
        const selected = option.value === value;
        // An unusable choice can't be picked, but stays enabled while selected so its warning is visible.
        const unavailable = !!option.unavailableReason;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={selected}
            disabled={disabled || (unavailable && !selected)}
            onClick={() => onChange(option.value)}
            className={cn(
              'flex cursor-pointer items-start gap-3 rounded-xl border px-4 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-60',
              selected
                ? 'border-brand bg-brand/10'
                : 'border-white/[0.08] bg-surface-input hover:border-white/20'
            )}
          >
            <span
              aria-hidden
              className={cn(
                'mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full border',
                selected ? 'border-brand' : 'border-white/30'
              )}
            >
              {selected && <span className="h-2 w-2 rounded-full bg-brand" />}
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-medium text-white">{option.label}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-muted-foreground">{option.description}</span>
              {unavailable && (
                <span className="mt-1 block text-xs font-medium text-amber-300">{option.unavailableReason}</span>
              )}
            </span>
          </button>
        );
      })}
    </div>
  );
}

/** Small "good to know" note for explanations that don't belong to a single control. */
export function HelpNote({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-xl border border-white/[0.08] bg-surface-input px-4 py-3 text-xs leading-relaxed text-subtle">
      {children}
    </div>
  );
}

/** Save bar shared by the simplified settings pages. */
export function SettingsSaveBar({ changed, busy, disabled, saved, error, savedText, onSave }: {
  changed: boolean;
  busy: boolean;
  disabled?: boolean;
  saved: boolean;
  error: string;
  savedText: string;
  onSave: () => void;
}) {
  return (
    // While there are unsaved changes the bar floats at the bottom of the page, so Save is always in reach.
    <div
      className={cn(
        'space-y-2',
        (changed || error) &&
          'sticky bottom-4 z-10 rounded-2xl border border-white/10 bg-surface-elevated/95 px-4 py-3 shadow-2xl backdrop-blur-md'
      )}
    >
      <div className="flex items-center justify-end gap-4">
        {changed && (
          <p role="status" className="mr-auto m-0 flex items-center gap-2 text-xs text-amber-300">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
            You have unsaved changes
          </p>
        )}
        <Button variant="primary" disabled={busy || disabled || !changed} onClick={onSave}>
          <Save className="mr-2 h-4 w-4" />
          {busy ? 'Saving…' : 'Save changes'}
        </Button>
      </div>
      {error && <p role="alert" className="m-0 text-sm text-rose-300">{error}</p>}
      {saved && <p role="status" className="m-0 text-sm text-emerald-300">{savedText}</p>}
    </div>
  );
}

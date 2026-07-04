import { SegmentedControl, useTheme, type ThemePreference } from '@flexcrew/ui';

const OPTIONS: ReadonlyArray<readonly [ThemePreference, string]> = [['system', 'System'], ['dark', 'Dark'], ['light', 'Light']];

/** Light/dark/system theme. The choice is remembered in this browser. */
export function AppearanceCard() {
  const theme = useTheme();
  return (
    <section aria-label="Appearance" className="space-y-3 rounded-2xl border border-white/10 bg-surface-card p-4">
      <h2 className="m-0 text-sm font-semibold text-white">Appearance</h2>
      <SegmentedControl label="Theme" value={theme.preference === 'custom' ? 'dark' : theme.preference} options={OPTIONS} onChange={theme.setPreference} />
    </section>
  );
}

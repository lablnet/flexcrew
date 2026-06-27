import { useRef } from 'react';
import { Moon, Monitor, Paintbrush, Sun, RotateCcw, Download, Upload } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { toHex } from '../../lib/theme/color.js';
import { useDisplayPrefs } from '../../hooks/useDisplayPrefs.js';
import { CODE_SIZE_RANGE, type CodeFont, type InterfaceSize } from '../../lib/displayPrefs.js';
import { useHexDraft, useThemeEditor } from '../../hooks/useThemeEditor.js';
import { DEFAULT_CUSTOM_THEME, OVERRIDE_KEYS, OVERRIDE_LABELS, THEME_PRESETS, deriveThemeVariables, type ThemePreference } from '../../lib/theme/themes.js';

const choices: ReadonlyArray<{ id: ThemePreference; label: string; hint: string; icon: typeof Sun }> = [
  { id: 'system', label: 'System', hint: 'Match your OS', icon: Monitor },
  { id: 'dark', label: 'Dark', hint: 'Easy on the eyes', icon: Moon },
  { id: 'light', label: 'Light', hint: 'Bright and clean', icon: Sun },
  { id: 'custom', label: 'Custom', hint: 'Your own colors', icon: Paintbrush },
];

function ColorField({ label, hint, value, onCommit, onReset }: { label: string; hint?: string; value: string; onCommit: (hex: string) => void; onReset?: () => void }) {
  const hex = useHexDraft(value, onCommit);
  return (
    <label className="flex items-center justify-between gap-4 py-3">
      <span className="text-sm font-medium text-white">{label}{hint && <span className="block text-xs font-normal text-muted-foreground">{hint}</span>}</span>
      <span className="flex items-center gap-2">
        {onReset && <button type="button" onClick={onReset} className="cursor-pointer rounded-md border-0 bg-transparent px-1.5 py-1 text-2xs text-subtle hover:bg-white/5 hover:text-white">Auto</button>}
        <input type="text" value={hex.draft} onChange={e => hex.onChange(e.target.value)} spellCheck={false} aria-invalid={!hex.valid} aria-label={`${label} hex value`}
          className={`w-24 rounded-lg border bg-surface-input px-2 py-1.5 font-mono text-xs text-white outline-none focus:ring-2 focus:ring-brand/40 ${hex.valid ? 'border-white/10' : 'border-red-400/60'}`} />
        <input type="color" value={value} onChange={e => onCommit(e.target.value)} aria-label={`${label} picker`}
          className="h-8 w-10 cursor-pointer rounded-lg border border-white/10 bg-transparent p-0.5" />
      </span>
    </label>
  );
}

/** Appearance settings: theme mode selection and the custom theme builder. Purely presentational. */
export function AppearanceSettings() {
  const t = useThemeEditor();
  const display = useDisplayPrefs();
  const fileInput = useRef<HTMLInputElement>(null);
  const derived = deriveThemeVariables({ ...t.custom, overrides: {} });
  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <div className="rounded-2xl bg-brand/10 p-3 ring-1 ring-brand/20"><Paintbrush className="h-6 w-6 text-brand-lighter" /></div>
        <div><h2 className="text-xl font-semibold text-white">Appearance</h2><p className="mt-2 text-sm text-muted-foreground">Choose how FlexCrew looks. Changes apply instantly and are saved on this device.</p></div>
      </div>

      <div role="radiogroup" aria-label="Theme" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {choices.map(({ id, label, hint, icon: Icon }) => {
          const active = t.preference === id;
          return (
            <button key={id} type="button" role="radio" aria-checked={active} onClick={() => t.setPreference(id)}
              className={`rounded-2xl border p-4 text-left transition ${active ? 'border-brand bg-brand/10 ring-1 ring-brand/40' : 'border-white/10 bg-white/[0.02] hover:bg-white/5'}`}>
              <Icon className={`mb-3 h-5 w-5 ${active ? 'text-brand-lighter' : 'text-subtle'}`} />
              <p className="text-sm font-medium text-white">{label}</p>
              <p className="mt-0.5 text-xs text-muted-foreground">{hint}</p>
            </button>
          );
        })}
      </div>

      <section aria-label="Display" className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
        <div className="border-b border-white/[0.06] px-5 py-4"><h3 className="m-0 text-sm font-semibold text-white">Display</h3><p className="mb-0 mt-0.5 text-xs text-muted-foreground">Size and code font apply instantly.</p></div>
        <div className="divide-y divide-white/[0.06] px-5">
          <Choice label="Interface size" hint="Scales text and spacing across the app." value={display.prefs.interfaceSize} onChange={(v: InterfaceSize) => display.update({ interfaceSize: v })}
            options={[['compact', 'Compact'], ['default', 'Default'], ['large', 'Large']]} />
          <Choice label="Code font" hint="Used for code blocks, diffs and tool output." value={display.prefs.codeFont} onChange={(v: CodeFont) => display.update({ codeFont: v })}
            options={[['mono', 'Monospace'], ['system', 'System font']]} />
          <label className="flex items-center justify-between gap-4 py-3">
            <span className="text-sm font-medium text-white">Code size<span className="block text-xs font-normal text-muted-foreground">{display.prefs.codeSize}px</span></span>
            <input type="range" min={CODE_SIZE_RANGE.min} max={CODE_SIZE_RANGE.max} value={display.prefs.codeSize} onChange={e => display.update({ codeSize: Number(e.target.value) })} aria-label="Code size" className="w-40 accent-brand" />
          </label>
        </div>
      </section>

      <section aria-label="Custom theme" className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
        <div className="flex items-center justify-between gap-3 border-b border-white/[0.06] px-5 py-4">
          <div><h3 className="text-sm font-semibold text-white">Custom theme</h3><p className="mt-0.5 text-xs text-muted-foreground">Editing a color switches to your custom theme.</p></div>
          <div className="flex gap-2">
            <input ref={fileInput} type="file" accept="application/json,.json" hidden onChange={e => { const f = e.target.files?.[0]; if (f) void t.importFile(f); e.target.value = ''; }} />
            <Button variant="outline" onClick={() => fileInput.current?.click()}><Upload className="mr-2 h-4 w-4" />Import</Button>
            <Button variant="outline" onClick={t.download}><Download className="mr-2 h-4 w-4" />Export</Button>
            <Button variant="outline" onClick={() => t.applyPreset({ ...DEFAULT_CUSTOM_THEME })}><RotateCcw className="mr-2 h-4 w-4" />Reset</Button>
          </div>
        </div>

        <div className="space-y-4 px-5 py-4">
          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-subtle">Presets</p>
            <div className="flex flex-wrap gap-2">
              {THEME_PRESETS.map(p => (
                <button key={p.name} type="button" onClick={() => t.applyPreset(p)} title={`${p.name} (${p.mode})`}
                  className="flex items-center gap-2 rounded-full border border-white/10 py-1 pl-1 pr-3 text-xs text-white transition hover:bg-white/5">
                  <span className="relative h-5 w-5 rounded-full border border-white/20" style={{ background: p.background }}><span className="absolute inset-1 rounded-full" style={{ background: p.accent }} /></span>{p.name}
                </button>
              ))}
            </div>
          </div>

          <div className="divide-y divide-white/[0.06]">
            <label className="flex items-center justify-between gap-4 py-3">
              <span className="text-sm font-medium text-white">Base mode<span className="block text-xs font-normal text-muted-foreground">Controls derived surfaces and scrollbars.</span></span>
              <select value={t.custom.mode} onChange={e => t.updateCustom({ mode: e.target.value === 'light' ? 'light' : 'dark' })}
                className="rounded-lg border border-white/10 bg-surface-input px-3 py-1.5 text-sm text-white outline-none">
                <option value="dark">Dark</option><option value="light">Light</option>
              </select>
            </label>
            <ColorField label="Background" value={t.custom.background} onCommit={t.setField('background')} />
            <ColorField label="Accent" value={t.custom.accent} onCommit={t.setField('accent')} />
            <ColorField label="Text" value={t.custom.text} onCommit={t.setField('text')} />
          </div>

          {t.importError && <p role="alert" className="text-xs text-red-300">{t.importError}</p>}

          <details className="group rounded-xl border border-white/10">
            <summary className="cursor-pointer list-none px-4 py-3 text-sm font-medium text-white">Advanced colors<span className="ml-2 text-xs font-normal text-muted-foreground">Override individual surfaces and status colors</span></summary>
            <div className="divide-y divide-white/[0.06] border-t border-white/[0.06] px-4">
              {OVERRIDE_KEYS.map(key => {
                const override = t.custom.overrides?.[key];
                return <ColorField key={key} label={OVERRIDE_LABELS[key].label} hint={OVERRIDE_LABELS[key].hint}
                  value={override ?? rgbVarToHex(derived, key)} onCommit={hex => t.setOverride(key, hex)} onReset={override ? () => t.setOverride(key, null) : undefined} />;
              })}
            </div>
          </details>

          {t.lowContrast && <p role="status" className="text-xs text-amber-300">Text contrast is {t.textContrast.toFixed(1)}:1. Aim for at least 4.5:1 so text stays readable.</p>}

          <div className="rounded-xl border border-white/10 bg-surface-card p-4" aria-label="Preview">
            <p className="text-sm font-semibold text-white">Preview</p>
            <p className="mt-1 text-xs text-subtle">Secondary text and <span className="text-brand-lighter">accent links</span> look like this.</p>
            <div className="mt-3 flex gap-2"><span className="rounded-lg bg-brand px-3 py-1.5 text-xs font-medium text-brand-on">Primary</span><span className="rounded-lg border border-white/10 bg-white/5 px-3 py-1.5 text-xs text-white">Secondary</span></div>
          </div>
        </div>
      </section>
    </div>
  );
}

const OVERRIDE_VARIABLE: Record<(typeof OVERRIDE_KEYS)[number], string> = {
  sidebar: '--c-sidebar', surface: '--c-card', input: '--c-input', hover: '--c-hover', subtle: '--c-subtle',
  success: '--c-success', warning: '--c-warning', danger: '--c-danger',
};

/** Shows the currently derived color (as hex) for a token so the picker starts from what the user sees. */
function rgbVarToHex(variables: Record<string, string>, key: (typeof OVERRIDE_KEYS)[number]): string {
  const [r, g, b] = (variables[OVERRIDE_VARIABLE[key]] ?? '0 0 0').split(' ').map(Number);
  return toHex({ r: r ?? 0, g: g ?? 0, b: b ?? 0 });
}

/** Small segmented control for a fixed set of options. */
function Choice<T extends string>({ label, hint, value, onChange, options }: { label: string; hint: string; value: T; onChange: (value: T) => void; options: ReadonlyArray<readonly [T, string]> }) {
  return (
    <div className="flex items-center justify-between gap-4 py-3">
      <span className="text-sm font-medium text-white">{label}<span className="block text-xs font-normal text-muted-foreground">{hint}</span></span>
      <div role="radiogroup" aria-label={label} className="flex rounded-lg bg-white/[0.05] p-0.5">
        {options.map(([id, text]) => (
          <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onChange(id)}
            className={`cursor-pointer rounded-md border-0 px-3 py-1.5 text-xs font-medium transition ${value === id ? 'bg-surface-hover text-white shadow-sm' : 'bg-transparent text-subtle hover:text-white'}`}>{text}</button>
        ))}
      </div>
    </div>
  );
}

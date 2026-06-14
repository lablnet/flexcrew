import { Button } from '@lablnet/ui';
import { Loader2, RefreshCw, Search } from 'lucide-react';
import { useSkillDiagnostics } from '../../hooks/useSkillDiagnostics.js';
import { SkillDiagnosticsPanel, SkillStatusBadge } from './SkillDiagnosticsPanel.js';
import { settingsInputClass } from './ProviderSettings.js';

export function SkillsSettings({ disabled, onCheckingChange }: { disabled: boolean; onCheckingChange?: (checking: boolean) => void }) {
  const diagnostics = useSkillDiagnostics(onCheckingChange);
  return <div className="space-y-6">
    <header className="flex items-start justify-between gap-3">
      <div><h2 className="text-xl font-semibold text-white">Skills</h2><p className="mt-2 text-sm leading-relaxed text-muted-foreground">Check what your current agent can use and what needs attention before a skill runs.</p></div>
      <Button variant="outline" aria-label="Refresh skill catalog" disabled={diagnostics.loading || !!diagnostics.checkingName} onClick={() => void diagnostics.refresh()}><RefreshCw className="h-4 w-4" /></Button>
    </header>
    {diagnostics.error && <div role="alert" className="rounded-lg border border-rose-500/20 bg-rose-500/5 p-3 text-sm text-rose-300">{diagnostics.error}</div>}
    <div className="relative"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted-foreground" /><input aria-label="Search skills" className={`${settingsInputClass} pl-9`} placeholder="Search skills by name or task" value={diagnostics.query} onChange={event => diagnostics.setQuery(event.target.value)} /></div>
    <p className="text-xs text-muted-foreground">Current agent: {diagnostics.role || 'Loading…'}. Results are specific to this agent and workspace.</p>
    {diagnostics.loading ? <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading skill catalog…</p> : <div className="grid min-w-0 grid-cols-1 gap-6 xl:grid-cols-[minmax(180px,0.8fr)_minmax(0,1.5fr)]">
      <nav aria-label="Skill catalog" className="max-h-64 space-y-1 overflow-y-auto rounded-xl border border-white/10 p-2 xl:max-h-[55vh]">
        {diagnostics.skills.map(skill => <button key={skill.name} type="button" aria-pressed={diagnostics.selectedName === skill.name} onClick={() => diagnostics.selectSkill(skill.name)} className={`w-full rounded-lg p-3 text-left transition-colors ${diagnostics.selectedName === skill.name ? 'bg-indigo-500/10 ring-1 ring-inset ring-indigo-500/20' : 'hover:bg-white/5'}`}>
          <span className="block break-all text-sm font-medium text-white">{skill.name}</span><span className="mt-2 inline-flex"><SkillStatusBadge status={skill.status} /></span>
        </button>)}
        {!diagnostics.skills.length && <p className="p-3 text-sm text-muted-foreground">No matching skills.</p>}
      </nav>
      <div className="min-w-0">{diagnostics.report ? <SkillDiagnosticsPanel report={diagnostics.report} checking={diagnostics.checkingName === diagnostics.selectedName} checksDisabled={disabled || !!diagnostics.checkingName} onRunChecks={() => void diagnostics.runChecks()} />
        : <p role="status" className="text-sm text-muted-foreground">{diagnostics.detailLoading ? 'Inspecting skill…' : 'Select a skill to see its diagnostics.'}</p>}</div>
    </div>}
  </div>;
}

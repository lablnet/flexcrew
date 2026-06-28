import { Button } from '@lablnet/ui';
import { Loader2, RefreshCw, ShieldCheck } from 'lucide-react';
import type { SkillDiagnosticCheck, SkillDiagnosticReport, SkillDiagnosticStatus } from '@flexcrew/core/types/skillDiagnostics.js';
import { checkStatusPresentation, skillAgentLabel, skillCheckTimestamp, skillStatusPresentation, supportedSkillAgentsLabel } from '../../utils/skillDiagnostics.js';

export function SkillStatusBadge({ status }: { status: SkillDiagnosticStatus }) {
  const presentation = skillStatusPresentation[status];
  return <span className={`inline-flex shrink-0 rounded-md px-2 py-1 text-2xs font-medium ${presentation.className}`}>{presentation.label}</span>;
}

function DiagnosticCheck({ check }: { check: SkillDiagnosticCheck }) {
  const presentation = checkStatusPresentation[check.status];
  return <li className="py-3 first:pt-0 last:pb-0">
    <div className="flex flex-wrap items-center justify-between gap-2"><span className="text-xs font-medium text-white">{check.label}</span><span className={`text-2xs ${presentation.className}`}>{presentation.label}</span></div>
    <p className="mt-1 break-words text-xs leading-relaxed text-muted-foreground">{check.detail}</p>
    {check.nextStep && <p className="mt-1.5 text-xs leading-relaxed text-indigo-200">{check.nextStep}</p>}
  </li>;
}

/** Display-only diagnostics: all probes, selection and computations belong to services/hooks. */
export function SkillDiagnosticsPanel({ report, checking, checksDisabled, onRunChecks }: {
  report: SkillDiagnosticReport; checking: boolean; checksDisabled: boolean; onRunChecks: () => void;
}) {
  return <section aria-label={`${report.name} diagnostics`} className="min-w-0 space-y-5">
    <header>
      <div className="flex flex-wrap items-center justify-between gap-2"><h3 className="break-all text-base font-semibold text-white">{report.name}</h3><SkillStatusBadge status={report.status} /></div>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">{report.description}</p>
      <p className="mt-2 text-2xs text-muted-foreground">{report.source} · Checking for: {skillAgentLabel(report.role)}</p>
      <p className="mt-1 text-2xs text-muted-foreground">Supported agents: {supportedSkillAgentsLabel(report.supportedAgents)}</p>
    </header>
    <div className="rounded-xl border border-white/10 bg-white/[0.02] p-4"><ul className="divide-y divide-white/5">{report.checks.map(check => <DiagnosticCheck key={check.id} check={check} />)}</ul></div>
    {report.scripts.length > 0 ? <div className="space-y-3">
      <h4 className="text-xs font-medium uppercase tracking-wider text-muted-foreground">Bundled operations</h4>
      {report.scripts.map(script => <article key={script.path} className="rounded-xl border border-white/10 p-4">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2"><h5 className="break-all font-mono text-xs text-white">{script.path}</h5><SkillStatusBadge status={script.status} /></div>
        <ul className="divide-y divide-white/5">{script.checks.map(check => <DiagnosticCheck key={check.id} check={check} />)}</ul>
        {script.networkApprovalRequired && <p className="mt-3 text-xs text-amber-300">Running this operation requires network approval. Diagnostics use no network.</p>}
      </article>)}
    </div> : <p className="text-sm text-muted-foreground">No bundled executable scripts. This skill provides instructions for the agent’s permitted tools.</p>}
    <footer className="space-y-3 border-t border-white/10 pt-4">
      <Button variant="outline" disabled={checksDisabled || !report.canCheck} onClick={onRunChecks}>
        {checking ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />}{checking ? 'Checking VM…' : 'Run checks'}
      </Button>
      <p role="status" className="text-xs text-muted-foreground">{skillCheckTimestamp(report.checkedAt)}</p>
      <p className="flex items-start gap-2 text-2xs leading-relaxed text-muted-foreground"><ShieldCheck className="mt-0.5 h-3.5 w-3.5 shrink-0" />Checks may start the VM. They inspect installed dependencies without sharing host folders, running skill scripts, installing packages, or exposing private skill content.</p>
    </footer>
  </section>;
}

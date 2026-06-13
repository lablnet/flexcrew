/** Interactive renderer fixture: exercises the real settings view and hook without native VM access. */
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import type { SkillDiagnosticCatalog, SkillDiagnosticReport } from '@flexcrew/core/types/skillDiagnostics.js';
import { SkillsSettings } from '../src/renderer/src/components/settings/SkillsSettings.js';
import '../src/renderer/src/index.css';

let role = 'cowork';
let failNext = false;
const listeners = new Set<(state: unknown) => void>();
const entries = [
  { name: 'data-analysis', description: 'Profile tabular datasets and create clear charts.', source: 'builtin' as const, status: 'not-checked' as const },
  { name: 'docx', description: 'Create and render Word documents.', source: 'builtin' as const, status: 'not-checked' as const },
];
const catalog = (): SkillDiagnosticCatalog => ({ scope: role, role, skills: entries.map(entry => ({ ...entry, status: role === 'chat' ? 'instructions-only' : entry.status })) });
function report(name: string, checked = false): SkillDiagnosticReport {
  const entry = entries.find(entry => entry.name === name)!;
  const permitted = role === 'cowork';
  const partial = name === 'docx';
  return {
    ...entry, role, status: !permitted ? 'instructions-only' : checked ? partial ? 'partial' : 'ready' : 'not-checked',
    canCheck: permitted, checkedAt: checked ? new Date().toISOString() : null,
    checks: [
      { id: 'instructions', label: 'Skill instructions', status: 'passed', detail: 'Instruction file is readable; its contents remain private.' },
      { id: 'access', label: 'Agent permissions', status: 'passed', detail: permitted ? 'Script execution is permitted for cowork.' : 'Instructions only · scripts require Cowork or Build' },
      { id: 'vm', label: 'Native VM', status: 'passed', detail: 'Sample native guest available' },
    ],
    scripts: [
      { path: partial ? 'scripts/create_docx.py' : 'scripts/analyze_dataset.py', status: checked ? 'ready' : 'not-checked', networkApprovalRequired: false,
        checks: [{ id: 'python', label: 'Executable: python3', status: checked ? 'passed' : 'not-checked', detail: checked ? 'Available in the skill VM.' : 'Not verified in the skill VM.' }] },
      ...(partial ? [{ path: 'scripts/render_docx.py', status: checked ? 'blocked' as const : 'not-checked' as const, networkApprovalRequired: false,
        checks: [{ id: 'office', label: 'Executable: libreoffice or soffice', status: checked ? 'missing' as const : 'not-checked' as const, detail: checked ? 'Missing from the skill VM.' : 'Not verified in the skill VM.', nextStep: 'Provide LibreOffice in the VM image, then run checks again.' }] }] : []),
    ],
  };
}

Object.assign(window, { agentApi: {
  skillDiagnosticCatalog: async () => catalog(),
  inspectSkill: async (name: string) => ({ scope: role, report: report(name) }),
  checkSkill: async (name: string) => {
    const scope = role;
    const result = report(name, true);
    await new Promise(resolve => setTimeout(resolve, 700));
    if (failNext) { failNext = false; throw new Error('Sample VM connection failure. Retry the checks.'); }
    return { scope, report: result };
  },
  onState: (callback: (state: unknown) => void) => { listeners.add(callback); return () => listeners.delete(callback); },
  onSettingsChanged: () => () => {},
} });

function switchAgent() {
  role = role === 'cowork' ? 'chat' : 'cowork';
  for (const listener of listeners) listener({ projectRoot: '/fixture', role, model: 'fixture:model' });
}

createRoot(document.getElementById('root')!).render(<StrictMode><div className="dark min-h-screen bg-surface-elevated p-8 text-white">
  <div className="mx-auto max-w-4xl space-y-6">
    <div className="flex flex-wrap gap-3 rounded-lg border border-white/10 p-3 text-xs text-muted-foreground"><span>Renderer test fixture · sample VM results</span><button onClick={switchAgent}>Switch agent</button><button onClick={() => { failNext = true; }}>Fail next check</button></div>
    <SkillsSettings disabled={false} />
  </div>
</div></StrictMode>);

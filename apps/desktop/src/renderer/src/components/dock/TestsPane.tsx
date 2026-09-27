import { FlaskConical, Play, Square, X } from 'lucide-react';
import type { TestTone } from '../../lib/testRuns.js';
import { useTestRun } from '../../hooks/useTestRun.js';

const tones: Record<TestTone, string> = { good: 'text-emerald-400', bad: 'text-red-400', busy: 'text-amber-300', quiet: 'text-subtle' };
const button = 'inline-flex h-7 cursor-pointer items-center gap-1 rounded-lg border border-white/[0.08] bg-white/[0.03] px-2.5 text-xs text-subtle transition hover:bg-white/[0.08] hover:text-white disabled:cursor-default disabled:opacity-40';

/** Test runs of the open Code chat as a pane: run a command, see what failed, ask the assistant to fix it. Markup only. */
export function TestsPane({ sessionName, root, onClose }: { sessionName: string | undefined; root: string | null | undefined; onClose: () => void }) {
  const tests = useTestRun({ sessionName, root });
  const { view } = tests;
  return (
    <section aria-label="Tests" data-docked="true" className="flex h-full min-h-0 flex-col bg-surface-sidebar text-white">
      <div className="pane-header flex min-h-14 shrink-0 flex-wrap items-center gap-x-2.5 gap-y-1.5 py-2 border-b border-white/[0.08] bg-surface-elevated px-4">
        <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-indigo-500/15 text-indigo-300"><FlaskConical size={17} /></div>
        <div className="min-w-0 flex-1">
          <h2 className="m-0 text-sm font-semibold text-white">Tests</h2>
          <p aria-label="Test status" className={`m-0 mt-0.5 truncate text-[11px] ${tones[view.tone]}`}>{view.headline}{view.counts ? ` · ${view.counts}` : ''}</p>
        </div>
        <button type="button" onClick={onClose} aria-label="Close tests" title="Close this pane" className="grid size-8 cursor-pointer place-items-center rounded-lg text-subtle transition hover:bg-white/[0.08] hover:text-white"><X size={17} /></button>
      </div>
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-white/[0.08] px-4 py-2">
        {tests.commands.length > 1 && (
          <select aria-label="Test command" value={tests.chosen} onChange={event => tests.choose(event.target.value)} disabled={view.canStop} className="max-w-[12rem] rounded-lg border border-white/10 bg-surface-input px-2 py-1 text-xs text-white">
            {tests.commands.map(command => <option key={command.name} value={command.name} title={command.command}>{command.name}</option>)}
          </select>
        )}
        {tests.commands.length === 1 && <code title={tests.commands[0]!.command} className="truncate text-[11px] text-subtle">{tests.commands[0]!.command}</code>}
        <span className="flex-1" />
        {view.canStop
          ? <button type="button" onClick={() => void tests.stop()} className={button}><Square size={12} />Stop</button>
          : <button type="button" onClick={() => void tests.run()} disabled={!view.canRun} className={`${button} !border-brand/40 !bg-brand/20 !text-white`}><Play size={12} />{view.failures.length || view.counts ? 'Run again' : 'Run tests'}</button>}
        {view.failures.length > 0 && <button type="button" onClick={tests.fixAll} title="Send the failed tests to the chat so the assistant fixes them" className={button}>Fix all</button>}
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
        {(tests.error || tests.problem || view.message) && <p role="alert" className="m-0 text-[11px] text-amber-300">{tests.error ?? tests.problem ?? view.message}</p>}
        {tests.commands.length === 0 && !tests.problem && <p className="m-0 text-center text-xs text-subtle">No test command found. Add a "test" script to package.json or a "tests" entry to .flexcrew/launch.json.</p>}
        {view.failures.map((finding, index) => (
          <article key={finding.id} aria-label="Failed test" className="rounded-lg border border-red-400/20 bg-red-500/[0.05] p-2.5">
            <div className="flex items-start gap-2">
              <p className="m-0 min-w-0 flex-1 break-words text-xs font-medium text-white">{finding.summary.replace(/^Test failed: /, '')}</p>
              {tests.canOpen(finding) && <button type="button" onClick={() => tests.openFailure(finding)} title="Open the file" className="cursor-pointer border-0 bg-transparent p-0 text-[11px] text-indigo-300 hover:underline">{finding.file}{finding.line ? `:${finding.line}` : ''}</button>}
              <button type="button" onClick={() => void tests.runOne(index)} disabled={!view.canRun} title="Run only this test again" className="cursor-pointer border-0 bg-transparent p-0 text-[11px] text-indigo-300 hover:underline disabled:cursor-default disabled:opacity-40">Run this one</button>
              <button type="button" onClick={() => tests.fix(finding)} className="cursor-pointer border-0 bg-transparent p-0 text-[11px] text-indigo-300 hover:underline">Fix this one</button>
            </div>
            <p className="m-0 mt-1 whitespace-pre-wrap break-words text-[11px] text-subtle">{finding.failureScenario}</p>
          </article>
        ))}
        {view.hiddenFailures > 0 && <p className="m-0 text-[11px] text-subtle">{view.hiddenFailures} more failed; the first ones are shown.</p>}
        {view.history.length > 1 && (
          <div aria-label="Earlier test runs" className="pt-1">
            <p className="m-0 mb-1 text-[11px] font-medium text-subtle">Earlier runs</p>
            <ul className="m-0 list-none space-y-0.5 p-0">
              {view.history.slice(1).map((entry, index) => <li key={index} className={`text-[11px] ${tones[entry.tone]}`}>{entry.label}</li>)}
            </ul>
          </div>
        )}
        {view.rawTail && <pre aria-label="Test output" className="m-0 max-h-80 overflow-auto whitespace-pre-wrap break-words rounded-lg bg-surface-code p-2.5 font-mono text-[11px] text-subtle">{view.rawTail}</pre>}
      </div>
    </section>
  );
}

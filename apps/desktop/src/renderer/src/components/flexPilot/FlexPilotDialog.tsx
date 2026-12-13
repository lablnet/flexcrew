import { MessageSquare, Play, RotateCcw, Send, Square, X } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@lablnet/ui';
import type { FlexPilotController } from '../../hooks/useFlexPilot.js';
import { DictationStatusStrip } from '../chat/attachments/DictationStatusStrip.js';
import { VoiceInputButton } from '../chat/attachments/VoiceInputButton.js';
import { isRunning, MODE_CHOICES, PACE_CHOICES, outcomeLabel, phaseLabel, resultLine, timingLine } from '../../lib/flexPilot.js';

const button = 'inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-xs text-white transition hover:bg-white/[0.08] disabled:cursor-default disabled:opacity-40';
const primary = `${button} !border-brand/40 !bg-brand/20`;
const field = 'w-full min-w-0 rounded-lg border border-white/10 bg-surface-input px-2.5 py-1.5 text-xs text-white outline-none focus:border-brand/50 disabled:opacity-60';

/** Flex Pilot: say a task, choose how it may act, watch it work and answer its questions. Markup only. */
export function FlexPilotDialog({ open, pilot, onClose }: { open: boolean; pilot: FlexPilotController; onClose: () => void }) {
  if (!open) return null;
  const { panel, form, change, problem, error } = pilot;
  const running = isRunning(panel);
  const timing = timingLine(panel.timing);
  return (
    <Dialog open onOpenChange={(next) => !next && onClose()}>
      <DialogContent aria-label="Flex Pilot" className="!max-w-[min(94vw,640px)] w-[94vw] !p-0 overflow-hidden flex max-h-[86vh] flex-col gap-0 bg-surface-sidebar border-white/10 text-white shadow-2xl">
        <div className="shrink-0 border-b border-white/[0.08] px-4 py-3">
          <DialogTitle className="m-0 text-sm font-semibold text-white">Flex Pilot</DialogTitle>
          <DialogDescription className="m-0 mt-0.5 text-[11px] text-subtle">
            Tell Flex Pilot what to do on your computer. It looks at the screen with the open chat's model (or the one set in Settings), asks before anything risky, never controls password managers or settings, and stops at once when you press Stop.
          </DialogDescription>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4 flex flex-col gap-3">
          {pilot.problems.length > 0 && (
            <div role="status" aria-label="Before Flex Pilot can work" className="flex flex-col gap-1.5 rounded-lg border border-amber-400/30 bg-amber-400/[0.06] p-3">
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {pilot.problems.map((item) => (
                  <li key={item.id} className="min-w-0 break-words text-xs text-white">
                    {item.label}{item.fix && <span className="text-subtle"> · {item.fix}</span>}
                  </li>
                ))}
              </ul>
              <div className="flex justify-end">
                <button type="button" onClick={pilot.checkReadiness} className={button}>Check again</button>
              </div>
            </div>
          )}
          {error && <p role="alert" className="m-0 text-xs text-amber-300">{error}</p>}

          {panel.questions.map((q) => (
            <div key={q.id} role="alertdialog" aria-label="Flex Pilot asks" className="flex flex-col gap-2 rounded-lg border border-amber-400/30 bg-amber-400/[0.06] p-3">
              <p className="m-0 break-words text-xs font-medium text-white">{q.summary}</p>
              <p className="m-0 break-words text-[11px] text-subtle">{q.reason}</p>
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={() => void pilot.answer(q.id, false)} className={button}>No</button>
                <button type="button" onClick={() => void pilot.answer(q.id, true)} className={primary}>Yes, go ahead</button>
              </div>
            </div>
          ))}

          <DictationStatusStrip {...pilot.dictation.strip} />
          <div className="flex items-start gap-2">
            <textarea ref={pilot.taskRef} aria-label="What should Flex Pilot do?" placeholder="What should Flex Pilot do? Type it, or press the microphone and say it: Flex Pilot starts when you stop talking." value={form.task} rows={3} disabled={running}
              onChange={(event) => change({ task: event.target.value })} className={`${field} resize-none`} />
            <VoiceInputButton {...pilot.dictation.button} />
          </div>
          <div className="flex flex-wrap gap-2">
            <input aria-label="App to work in" placeholder="App to work in (empty: the whole screen)" value={form.app} disabled={running}
              onChange={(event) => change({ app: event.target.value })} className={`${field} flex-1 basis-56`} />
            <select aria-label="How Flex Pilot may act" value={form.mode} disabled={running}
              onChange={(event) => change({ mode: event.target.value as typeof form.mode })} className={`${field} w-auto flex-none`}>
              {MODE_CHOICES.map((choice) => <option key={choice.mode} value={choice.mode}>{choice.label}</option>)}
            </select>
            <select aria-label="How fast Flex Pilot acts" value={form.pace} disabled={running}
              onChange={(event) => change({ pace: event.target.value as typeof form.pace })} className={`${field} w-auto flex-none`}>
              {PACE_CHOICES.map((choice) => <option key={choice.pace} value={choice.pace}>{choice.label}</option>)}
            </select>
          </div>
          <p className="m-0 text-[11px] text-subtle">{MODE_CHOICES.find((choice) => choice.mode === form.mode)?.description}</p>
          {form.mode === 'drive' && (
            <label className="flex items-start gap-2 text-xs text-white">
              <input type="checkbox" checked={form.driveConsent} disabled={running} onChange={(event) => change({ driveConsent: event.target.checked })} className="mt-0.5" />
              <span className="min-w-0 break-words">Let Flex Pilot move my pointer and type in {form.app.trim() || 'any app on the screen'} for this task.</span>
            </label>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <p role="status" className="m-0 min-w-0 truncate text-xs text-subtle" title={panel.view?.note || undefined}>
              {panel.result ? resultLine(panel.result) : panel.view ? `${phaseLabel(panel.view.phase)} · ${panel.view.steps} steps` : problem ?? 'Ready'}
            </p>
            {pilot.canContinueInChat && (
              <button type="button" onClick={() => { pilot.continueInChat(); onClose(); }} className={button} title="Open a new chat with this task and what Flex Pilot did, ready to send"><MessageSquare size={12} />Continue in a chat</button>
            )}
            {running ? (
              <button type="button" onClick={() => void pilot.stop()} className={button}><Square size={12} />Stop</button>
            ) : (
              <button type="button" onClick={() => void pilot.start()} disabled={!!problem} className={primary}><Play size={12} />Start</button>
            )}
          </div>

          {pilot.steerable && (
            <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void pilot.steer(); }}>
              <input aria-label="Change the task" placeholder="Change the task: what it should do instead, or also" value={pilot.steerText}
                onChange={(event) => pilot.setSteerText(event.target.value)} className={`${field} flex-1 basis-56`} />
              <button type="submit" disabled={!pilot.steerText.trim()} className={button}><Send size={12} />Send</button>
            </form>
          )}

          {timing && <p className="m-0 break-words text-[11px] text-subtle">{timing}</p>}

          <details className="rounded-lg border border-white/[0.06] bg-black/10 p-2">
            <summary className="cursor-pointer text-xs text-white">Your instructions and app notes</summary>
            <div className="mt-2 flex flex-col gap-2">
              <p className="m-0 text-[11px] text-subtle">Flex Pilot reads these in every task. They never override its safety rules, and it never keeps passwords or keys.</p>
              <textarea aria-label="Your instructions for Flex Pilot" placeholder="For example: use my work account; write in British English." value={pilot.notes.instructions} rows={2}
                onChange={(event) => pilot.notes.setInstructions(event.target.value)} className={`${field} resize-none`} />
              <div className="flex flex-wrap justify-end gap-2">
                <button type="button" onClick={() => void pilot.notes.resetNotes()} className={button}>Clear all</button>
                <button type="button" onClick={() => void pilot.notes.saveInstructions()} className={button}>Save instructions</button>
              </div>
              {pilot.notes.app ? (
                <>
                  <p className="m-0 truncate text-[11px] text-subtle" title={pilot.notes.app}>Notes for {pilot.notes.app} (sent only when Flex Pilot works in it)</p>
                  {pilot.notes.appNotes.length > 0 && (
                    <ul className="m-0 flex list-none flex-col gap-1 p-0">
                      {pilot.notes.appNotes.map((note, index) => (
                        <li key={`${index}-${note}`} className="flex min-w-0 items-center gap-2 text-xs text-white">
                          <span className="min-w-0 flex-1 break-words">{note}</span>
                          <button type="button" aria-label="Remove this note" onClick={() => void pilot.notes.removeNote(index)} className="shrink-0 cursor-pointer text-subtle hover:text-white"><X size={12} /></button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void pilot.notes.addNote(); }}>
                    <input aria-label="New note for this app" placeholder="A note for this app" value={pilot.notes.noteText}
                      onChange={(event) => pilot.notes.setNoteText(event.target.value)} className={`${field} flex-1 basis-56`} />
                    <button type="submit" disabled={!pilot.notes.noteText.trim()} className={button}>Add note</button>
                  </form>
                </>
              ) : (
                <p className="m-0 text-[11px] text-subtle">Name an app above to keep notes for it.</p>
              )}
              {pilot.notes.message && <p role="status" className="m-0 text-[11px] text-subtle">{pilot.notes.message}</p>}
            </div>
          </details>

          {!running && pilot.history.length > 0 && (
            <section aria-label="Recent tasks" className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="m-0 text-[11px] font-medium uppercase tracking-wide text-subtle">Recent tasks</h3>
                <button type="button" onClick={() => void pilot.clearHistory()} className="cursor-pointer text-[11px] text-subtle hover:text-white">Clear</button>
              </div>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {pilot.history.map((row) => (
                  <li key={row.id} className="flex min-w-0 items-center gap-2 rounded-lg border border-white/[0.06] bg-black/10 px-2 py-1.5">
                    <div className="min-w-0 flex-1">
                      <p className="m-0 truncate text-xs text-white" title={row.task}>{row.task}</p>
                      <p className="m-0 truncate text-[11px] text-subtle" title={row.detail}>{row.detail}</p>
                    </div>
                    <button type="button" onClick={() => void pilot.replay(row.id)} className={button} title="Plan this task again without acting (Dry-run)"><RotateCcw size={12} />Plan again</button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {panel.log.length > 0 && (
            <ol aria-label="What Flex Pilot did" className="m-0 flex list-none flex-col gap-1 rounded-lg border border-white/[0.06] bg-black/10 p-2">
              {panel.log.map((entry) => (
                <li key={entry.id} className="flex min-w-0 items-baseline gap-2 text-[11px]">
                  {entry.kind === 'said' ? (
                    <span className="min-w-0 break-words text-white">{entry.text}</span>
                  ) : (
                    <>
                      <code className="min-w-0 flex-1 truncate text-subtle" title={entry.text}>{entry.text}</code>
                      <span className="shrink-0 text-subtle" title={entry.reason}>{outcomeLabel(entry.outcome)}</span>
                    </>
                  )}
                </li>
              ))}
            </ol>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

import { useRef } from 'react';
import { Bookmark, Copy, ListPlus, MessageSquare, MicOff, MousePointer2, Play, RotateCcw, Send, Settings, Square, X } from 'lucide-react';
import type { FlexPilotBarController } from '../../hooks/useFlexPilotBar.js';
import { useReportHeight } from '../../hooks/useReportHeight.js';
import { useStickToBottom } from '../../hooks/useStickToBottom.js';
import { DictationStatusStrip } from '../chat/attachments/DictationStatusStrip.js';
import { FlexPilotQuestion } from './FlexPilotQuestion.js';
import { VoiceInputButton } from '../chat/attachments/VoiceInputButton.js';
import { MODE_CHOICES, lineReason, outcomeLabel, resultLine, timingLine } from '../../lib/flexPilot.js';

const button = 'inline-flex h-7 shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-lg border border-white/[0.08] bg-white/[0.04] px-2.5 text-xs text-white transition hover:bg-white/[0.1] disabled:cursor-default disabled:opacity-40';
const primary = `${button} !border-brand/40 !bg-brand/20`;
const link = 'cursor-pointer border-0 bg-transparent p-0 text-[11px] text-subtle hover:text-white';
const heading = 'm-0 text-[10px] font-semibold uppercase tracking-wide text-subtle';

/**
 * The Flex Pilot bar, like a menu-bar popover: one field for the task (typed or spoken), the mode,
 * what is happening now with Stop, questions to answer, the result and recent tasks. Markup only.
 */
export function FlexPilotBar({ pilot, onHeight }: { pilot: FlexPilotBarController; onHeight: (height: number) => void }) {
  const root = useRef<HTMLDivElement>(null);
  const { panel, form, change, running } = pilot;
  // The body keeps the newest step in view while a task runs, unless the user scrolls up to read.
  const body = useStickToBottom([panel.log.length]);
  useReportHeight(root, onHeight, body.ref);
  const mode = MODE_CHOICES.find((choice) => choice.mode === form.mode);
  const waiting = panel.questions.length > 0;
  const timing = timingLine(panel.timing);
  const dot = waiting || pilot.problems.length > 0 ? 'bg-amber-400' : running ? 'bg-brand' : 'bg-emerald-400';
  return (
    <div ref={root} aria-label="Flex Pilot" className="flex max-h-screen flex-col overflow-hidden rounded-xl border border-white/10 bg-surface-sidebar text-white shadow-2xl"
      onKeyDown={(event) => { if (event.key === 'Escape' && !event.defaultPrevented) pilot.hide(); else pilot.voiceKey(event); }}>
      <header className="app-drag flex shrink-0 items-center gap-2 px-3.5 pb-2 pt-3">
        <MousePointer2 size={15} className="shrink-0 text-brand-lighter" />
        <h1 className="m-0 text-sm font-semibold">Flex Pilot</h1>
        <span className="flex min-w-0 flex-1 items-center justify-end gap-1.5">
          <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dot}`} />
          <span role="status" className="min-w-0 truncate text-[11px] text-subtle" title={panel.view?.note || pilot.status}>{pilot.status}</span>
        </span>
        <button type="button" aria-label="Flex Pilot settings" title="Settings" onClick={pilot.openSettings} className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-subtle hover:bg-white/[0.08] hover:text-white"><Settings size={13} /></button>
      </header>

      {/* Scrolls once the bar reaches its tallest; header and footer stay. */}
      <div ref={body.ref} onScroll={body.onScroll} className="min-h-0 flex-1 overflow-y-auto">
      <div className="flex flex-col gap-2.5 px-3.5 pb-3">
        {/* The introduction lists the same problems with their fixes while it is shown. */}
        {!pilot.welcome && pilot.problems.length > 0 && (
          <div role="status" aria-label="Before Flex Pilot can work" className="flex flex-col gap-1 rounded-lg border border-amber-400/30 bg-amber-400/[0.06] p-2.5">
            <ul className="m-0 flex list-none flex-col gap-1 p-0">
              {pilot.problems.map((item) => (
                <li key={item.id} className="min-w-0 break-words text-xs text-white">{item.label}{item.fix && <span className="text-subtle"> · {item.fix}</span>}</li>
              ))}
            </ul>
            <button type="button" onClick={pilot.checkReadiness} className={`${link} self-end`}>Check again</button>
          </div>
        )}

        {/* Pinned while the list scrolls: a question, a problem, and the running task with Stop stay in view. */}
        <div className="sticky top-0 z-10 -mx-3.5 flex flex-col gap-2.5 bg-surface-sidebar px-3.5 pb-1.5 empty:hidden">
          {panel.questions.map((q) => (
            <FlexPilotQuestion
              key={q.id}
              question={q}
              onAnswer={(approved) => void pilot.answer(q.id, approved)}
              onHold={(holding) => pilot.hold(q.id, holding)}
              buttonClass={button}
              primaryClass={primary}
            />
          ))}

          {pilot.error && <p role="alert" className="m-0 break-words text-xs text-amber-300">{pilot.error}</p>}
          {running && panel.view && (
            <section aria-label="Now" className="flex flex-col gap-2 rounded-lg border border-white/[0.06] bg-black/10 p-2.5">
              <div className="flex min-w-0 items-start gap-2">
                <p className="m-0 min-w-0 flex-1 whitespace-pre-wrap break-words text-xs font-medium">{panel.view.task}</p>
                <button type="button" onClick={() => void pilot.stop()} className={button}><Square size={10} className="fill-current text-red-300" />Stop</button>
              </div>
              {pilot.steerable && (
                <form className="flex gap-1.5" onSubmit={(event) => { event.preventDefault(); void pilot.steer(); }}>
                  <input aria-label="Change the task" placeholder="Change the task, or add to it" value={pilot.steerText}
                    onChange={(event) => pilot.setSteerText(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-input px-2 py-1 text-xs text-white outline-none focus:border-brand/50" />
                  <button type="submit" aria-label="Send the change" disabled={!pilot.steerText.trim()} className={button}><Send size={12} /></button>
                </form>
              )}
              <form className="flex gap-1.5" onSubmit={(event) => { event.preventDefault(); void pilot.queueLater(); }}>
                <input aria-label="A task for later" placeholder="Add a task for after this one" value={pilot.laterText}
                  onChange={(event) => pilot.setLaterText(event.target.value)} className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-input px-2 py-1 text-xs text-white outline-none focus:border-brand/50" />
                <button type="submit" aria-label="Add it to the list" disabled={!pilot.laterText.trim()} className={button}><ListPlus size={12} /></button>
              </form>
            </section>
          )}
        </div>

        {!running && pilot.welcome && (
          <section aria-label="Welcome to Flex Pilot" className="flex flex-col gap-2 rounded-lg border border-brand/30 bg-brand/[0.06] p-2.5">
            <h2 className="m-0 text-xs font-semibold">Welcome to Flex Pilot</h2>
            <p className="m-0 break-words text-[11px] text-white">Tell it a task and it does it on this computer: it looks at the screen and clicks and types in apps. Choose how much it may do below each time: plan only, show you, work in the background, or take over. It asks before anything risky, and Stop always works.</p>
            <p className="m-0 break-words text-[11px] text-subtle">{pilot.welcome.destination}</p>
            {pilot.welcome.missing.length > 0 && (
              <ul aria-label="Still to set up" className="m-0 flex list-none flex-col gap-1.5 p-0">
                {pilot.welcome.missing.map((item) => (
                  <li key={item.id} className="flex min-w-0 flex-col gap-1 text-[11px]">
                    <span className="min-w-0 break-words text-white">{item.label}{item.fix && <span className="text-subtle"> · {item.fix}</span>}</span>
                    {item.target && <button type="button" onClick={() => pilot.openFix(item.target!)} className={`${button} self-start`}>{item.target === 'flex-pilot-settings' ? 'Open Settings' : 'Open the privacy setting'}</button>}
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap justify-end gap-1.5">
              <button type="button" onClick={() => void pilot.practice()} disabled={!pilot.welcome.canPractice} title="Flex Pilot plans a small task without touching anything" className={button}>Practice safely</button>
              <button type="button" onClick={pilot.dismissWelcome} className={primary}>Got it</button>
            </div>
          </section>
        )}

        {!running && (
          <>
            <DictationStatusStrip {...pilot.dictation.strip} wrap />
            <div className="flex items-start gap-1.5 rounded-lg border border-white/10 bg-surface-input px-1.5 py-1 focus-within:border-brand/50">
              <VoiceInputButton {...pilot.dictation.button} />
              <button type="button" aria-pressed={pilot.muted} aria-label={pilot.muted ? 'Unmute the microphone' : 'Mute the microphone'} title={pilot.muted ? 'Microphone muted: Flex Pilot does not listen' : 'Mute the microphone'} onClick={pilot.toggleMute}
                className={`mt-0.5 grid h-7 w-7 shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent hover:bg-white/[0.08] ${pilot.muted ? 'text-amber-300' : 'text-subtle hover:text-white'}`}><MicOff size={13} /></button>
              <textarea ref={pilot.taskRef} aria-label="What should Flex Pilot do?" placeholder="Ask Flex Pilot to do something" value={form.task} rows={2} autoFocus
                onChange={(event) => change({ task: event.target.value })}
                onKeyDown={(event) => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void pilot.start(); } }}
                className="min-w-0 flex-1 resize-none border-0 bg-transparent py-1.5 text-sm text-white outline-none placeholder:text-subtle" />
            </div>
            <div className="flex min-w-0 items-center gap-2 text-[11px] text-subtle">
              <span className="min-w-0 truncate" title={pilot.target}>In: <span className="text-white">{pilot.target}</span></span>
              {form.app.trim() && <button type="button" aria-label="Work on the whole screen instead" onClick={pilot.aimAtScreen} className="shrink-0 cursor-pointer border-0 bg-transparent p-0 text-subtle hover:text-white"><X size={11} /></button>}
              <span className="ml-auto min-w-0 truncate" title={`${pilot.voiceHint} · Enter to start · Esc to close`}>{pilot.muted ? 'Microphone muted' : pilot.voiceHint} · Enter to start · Esc to close</span>
            </div>
            <div role="radiogroup" aria-label="How Flex Pilot may act" className="grid grid-cols-4 gap-0.5 rounded-lg bg-black/20 p-0.5">
              {MODE_CHOICES.map((choice) => (
                <button key={choice.mode} type="button" role="radio" aria-checked={form.mode === choice.mode} title={choice.description} onClick={() => change({ mode: choice.mode })}
                  className={`min-w-0 cursor-pointer truncate rounded-md border-0 px-1 py-1 text-[11px] transition ${form.mode === choice.mode ? 'bg-white/[0.12] text-white' : 'bg-transparent text-subtle hover:text-white'}`}>{choice.label}</button>
              ))}
            </div>
            <p className="m-0 text-[11px] text-subtle">{mode?.description}</p>
            {form.mode === 'drive' && (
              <label className="flex items-start gap-2 text-xs text-white">
                <input type="checkbox" checked={form.driveConsent} onChange={(event) => change({ driveConsent: event.target.checked })} className="mt-0.5" />
                <span className="min-w-0 break-words">Let Flex Pilot move my pointer and type in {form.app.trim() || 'any app on the screen'} for this task.</span>
              </label>
            )}
            <div className="flex justify-end">
              <button type="button" onClick={() => void pilot.start()} disabled={!!pilot.problem} title={pilot.problem ?? undefined} className={primary}><Play size={12} />Start</button>
            </div>
          </>
        )}


        {panel.log.length > 0 && (
          <ol aria-label="What Flex Pilot did" className="m-0 flex list-none flex-col gap-0.5 p-0">
            {panel.log.map((entry) => (
              <li key={entry.id} className="flex min-w-0 flex-col text-[11px]">
                {entry.kind === 'said' ? (
                  <span className="min-w-0 break-words text-white">{entry.text}</span>
                ) : (
                  <>
                    <span className="flex min-w-0 items-baseline gap-2">
                      <code className="min-w-0 flex-1 whitespace-pre-wrap break-all text-subtle">{entry.text}</code>
                      <span className="shrink-0 text-subtle" title={entry.reason}>{outcomeLabel(entry.outcome)}</span>
                    </span>
                    {lineReason(entry.outcome, entry.reason) && (
                      <span className="min-w-0 break-words pl-2 text-amber-300/90" title={entry.reason}>{lineReason(entry.outcome, entry.reason)}</span>
                    )}
                  </>
                )}
              </li>
            ))}
          </ol>
        )}

        {!running && panel.result && (
          <section aria-label="Last task" className="flex flex-col gap-1 rounded-lg border border-white/[0.06] bg-black/10 p-2.5">
            {panel.view?.task && <p className="m-0 whitespace-pre-wrap break-words text-xs font-medium">{panel.view.task}</p>}
            <p className="m-0 break-words text-[11px] text-white">{resultLine(panel.result)}</p>
            {pilot.answerText && (
              <div aria-label="Answer" className="flex flex-col gap-1.5 rounded-md border border-white/[0.06] bg-white/[0.03] p-2">
                <p className="m-0 whitespace-pre-wrap break-words text-xs text-white">{pilot.answerText}</p>
                <button type="button" onClick={() => void pilot.copyAnswer()} className={`${button} self-start`} title="Copy the answer to the clipboard"><Copy size={12} />{pilot.copied ? 'Copied' : 'Copy'}</button>
              </div>
            )}
            {timing && <p className="m-0 break-words text-[11px] text-subtle">{timing}</p>}
            {pilot.taskCost && <p className="m-0 break-words text-[11px] text-subtle">{pilot.taskCost}</p>}
            {pilot.routineOffer && (
              <form aria-label="Save as a routine" className="mt-1 flex flex-col gap-1.5 border-t border-white/[0.06] pt-2" onSubmit={(event) => { event.preventDefault(); void pilot.saveRoutine(); }}>
                <p className="m-0 text-[11px] text-subtle">Save this as a routine to run it again by name. Its steps:</p>
                <ol className="m-0 flex list-decimal flex-col gap-0.5 pl-4 text-[11px] text-white">
                  {pilot.routineOffer.steps.map((step, index) => <li key={index} className="min-w-0 break-words">{step}</li>)}
                </ol>
                <div className="flex gap-1.5">
                  <input aria-label="Routine name" value={pilot.routineName} onChange={(event) => pilot.setRoutineName(event.target.value)}
                    className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-input px-2 py-1 text-xs text-white outline-none focus:border-brand/50" />
                  <button type="submit" disabled={!pilot.routineName.trim()} className={button}><Bookmark size={12} />Save routine</button>
                </div>
              </form>
            )}
            {pilot.routineSaved && <p role="status" className="m-0 text-[11px] text-subtle">Saved. Say or type "run {pilot.routineName.trim()}" to run it again.</p>}
            {pilot.canContinueInChat && (
              <button type="button" onClick={pilot.continueInChat} className={`${button} self-start`} title="Open a new chat with this task and what Flex Pilot did, ready to send"><MessageSquare size={12} />Continue in a chat</button>
            )}
          </section>
        )}

        {pilot.book.length > 0 && (
          <section aria-label="Up next" className="flex flex-col gap-1">
            <h2 className={heading}>Up next</h2>
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {pilot.book.map((row) => (
                <li key={row.id} className="flex min-w-0 items-center gap-2 rounded-md px-1 py-1 hover:bg-white/[0.04]">
                  <div className="min-w-0 flex-1">
                    <p className="m-0 line-clamp-2 break-words text-xs" title={row.title}>{row.title}</p>
                    <p className={`m-0 truncate text-[10px] ${row.suggested ? 'text-amber-300/90' : 'text-subtle'}`} title={row.detail}>{row.detail}</p>
                  </div>
                  {!running && (
                    <button type="button" aria-label={`Start: ${row.title}`} title="Start it now with the mode chosen above" onClick={() => void pilot.startTask(row.id)}
                      className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-subtle hover:bg-white/[0.08] hover:text-white"><Play size={12} /></button>
                  )}
                  <button type="button" aria-label={`Remove: ${row.title}`} title="Remove it from the list" onClick={() => void pilot.removeTask(row.id)}
                    className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-subtle hover:bg-white/[0.08] hover:text-white"><X size={12} /></button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {!running && pilot.routines.length > 0 && (
          <section aria-label="Routines" className="flex flex-col gap-1">
            <h2 className={heading}>Routines</h2>
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {pilot.routines.map((row) => (
                <li key={row.name} className="flex min-w-0 flex-col gap-1 rounded-md px-1 py-1 hover:bg-white/[0.04]">
                  <div className="flex min-w-0 items-center gap-2">
                  <button type="button" aria-expanded={pilot.openRoutine === row.name} aria-label={`Review routine: ${row.name}`} onClick={() => pilot.toggleRoutine(row.name)}
                    className="min-w-0 flex-1 cursor-pointer border-0 bg-transparent p-0 text-left text-white">
                    <p className="m-0 truncate text-xs" title={row.name}>{row.name}</p>
                    <p className="m-0 truncate text-[10px] text-subtle" title={row.detail}>{row.detail}</p>
                  </button>
                  <button type="button" aria-label={`Run routine: ${row.name}`} title="Run it again with the mode chosen above" onClick={() => void pilot.runRoutine(row.name)}
                    className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-subtle hover:bg-white/[0.08] hover:text-white"><Play size={12} /></button>
                  <button type="button" aria-label={`Remove routine: ${row.name}`} title="Remove this routine" onClick={() => void pilot.removeRoutine(row.name)}
                    className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-subtle hover:bg-white/[0.08] hover:text-white"><X size={12} /></button>
                  </div>
                  {pilot.openRoutine === row.name && (
                    <div className="flex flex-col gap-1.5 pl-1">
                      <ol aria-label={`Steps of ${row.name}`} className="m-0 flex list-decimal flex-col gap-0.5 pl-4 text-[11px] text-white">
                        {row.steps.map((step, index) => <li key={index} className="min-w-0 break-words">{step}</li>)}
                      </ol>
                      <form className="flex gap-1.5" onSubmit={(event) => { event.preventDefault(); void pilot.renameOpenRoutine(); }}>
                        <input aria-label="New name for the routine" value={pilot.routineRename} onChange={(event) => pilot.setRoutineRename(event.target.value)}
                          className="min-w-0 flex-1 rounded-lg border border-white/10 bg-surface-input px-2 py-1 text-xs text-white outline-none focus:border-brand/50" />
                        <button type="submit" disabled={!pilot.routineRename.trim() || pilot.routineRename.trim() === row.name} className={button}>Rename</button>
                      </form>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )}

        {!running && pilot.history.length > 0 && (
          <section aria-label="Recent tasks" className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <h2 className={heading}>Recent</h2>
              <button type="button" onClick={() => void pilot.clearHistory()} className={link}>Clear</button>
            </div>
            <ul className="m-0 flex list-none flex-col gap-0.5 p-0">
              {pilot.history.map((row) => (
                <li key={row.id} className="flex min-w-0 items-center gap-2 rounded-md px-1 py-1 hover:bg-white/[0.04]">
                  <div className="min-w-0 flex-1">
                    <p className="m-0 line-clamp-2 break-words text-xs" title={row.task}>{row.task}</p>
                    <p className="m-0 truncate text-[10px] text-subtle" title={row.detail}>{row.detail}</p>
                  </div>
                  <button type="button" aria-label={`Plan again: ${row.task}`} onClick={() => void pilot.replay(row.id)} title="Plan this task again without acting (Plan only)"
                    className="grid h-6 w-6 shrink-0 cursor-pointer place-items-center rounded-md border-0 bg-transparent text-subtle hover:bg-white/[0.08] hover:text-white"><RotateCcw size={12} /></button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>

      </div>

      <footer className="flex shrink-0 items-center gap-3 border-t border-white/[0.06] px-3.5 py-2">
        <button type="button" onClick={pilot.openSettings} className={link}>Settings</button>
        {!pilot.welcome && <button type="button" onClick={pilot.showWelcome} className={link}>Introduction</button>}
        {pilot.usage && <span aria-label="Spent today" className="shrink-0 text-[10px] text-subtle" title="Estimated spend today in all of FlexCrew; today's limit applies to it">{pilot.usage}</span>}
        <span className="ml-auto min-w-0 truncate text-[10px] text-subtle" title="Asks before anything risky · Stop anytime">Asks before anything risky · Stop anytime</span>
      </footer>
    </div>
  );
}

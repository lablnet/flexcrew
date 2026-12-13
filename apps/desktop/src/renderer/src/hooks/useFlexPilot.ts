import { useCallback, useEffect, useReducer, useRef, useState } from 'react';
import type { PilotHostEvent } from '@flexcrew/core/services/flexPilot/desktop/pilotController.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { steeringProblem } from '@flexcrew/core/services/flexPilot/planner/steering.js';
import type { PilotRunRecord } from '@flexcrew/core/services/flexPilot/history/runHistory.js';
import { EMPTY_PILOT_NOTES, type PilotNotes } from '@flexcrew/core/services/flexPilot/notes/pilotNotes.js';
import type { PilotReadiness } from '@flexcrew/core/services/flexPilot/session/readiness.js';
import { getReadAloudPlayer } from '../lib/voice/readAloud.js';
import { appNotesOf, canSteer, spokenUpdate, handoffPrompt, historyRows, notesApp, EMPTY_FORM, EMPTY_PANEL, formProblem, rememberedPace, isRunning, reduceFlexPilot, requestFromForm, spokenTaskReady, updateForm, type FlexPilotForm } from '../lib/flexPilot.js';
import { useComposerDictation } from './useComposerDictation.js';
import { dispatchAppCommand } from '../lib/appCommands.js';
import { createPersistedString } from '../lib/persistedString.js';

/** How long the dialog has to open before a summon starts listening. */
const SUMMON_LISTEN_DELAY_MS = 250;

/** The pace the user chose last time, kept between runs. */
const paceStore = createPersistedString('flexcrew.flexPilot.pace.v1');

/**
 * Flex Pilot in the window: the run the host reports, the form for the next
 * one, and the actions. It listens all the time, not only while the dialog
 * is open, so a question from a running task is never missed: `onAttention`
 * opens the dialog when one arrives.
 */
export function useFlexPilot(onAttention: () => void) {
  const [panel, dispatch] = useReducer(reduceFlexPilot, EMPTY_PANEL);
  /** The run started by speaking, whose updates are read aloud; set when the next run shows up. */
  const speakNext = useRef(false);
  const spokenRun = useRef<string | null>(null);
  const spokenCount = useRef(0);
  const [form, setForm] = useState<FlexPilotForm>(() => ({ ...EMPTY_FORM, pace: rememberedPace(paceStore.get()) }));
  const [error, setError] = useState<string | null>(null);

  // Whether Flex Pilot can work here: checked when the window starts, on demand, and after a refusal.
  const [readiness, setReadiness] = useState<PilotReadiness | null>(null);
  const checkReadiness = useCallback(() => {
    void window.agentApi.flexPilotReadiness().then(setReadiness).catch(() => undefined);
  }, []);
  useEffect(checkReadiness, [checkReadiness]);

  // Past runs: read when the window starts and again when a run ends.
  const [records, setRecords] = useState<PilotRunRecord[]>([]);
  const loadHistory = useCallback(() => {
    void window.agentApi.flexPilotHistory().then(setRecords).catch(() => undefined);
  }, []);
  useEffect(loadHistory, [loadHistory]);

  useEffect(() => {
    void window.agentApi.flexPilotState().then((view) => { if (view) dispatch({ type: 'state', view }); }).catch(() => undefined);
    return window.agentApi.onFlexPilotEvent((event: PilotHostEvent) => {
      dispatch(event);
      // A task the user said aloud is answered aloud: its words, questions and how it ended.
      if (event.type === 'state' && speakNext.current && event.view.id !== spokenRun.current) {
        spokenRun.current = event.view.id;
        speakNext.current = false;
      }
      const spoken = spokenRun.current !== null ? spokenUpdate(event) : null;
      if (spoken) getReadAloudPlayer().toggle(`flex-pilot:${spokenRun.current}:${++spokenCount.current}`, spoken);
      if (event.type === 'finished' && event.id === spokenRun.current) spokenRun.current = null;
      if (event.type === 'confirm') onAttention();
      if (event.type === 'finished') loadHistory();
    });
  }, [onAttention, loadHistory]);

  // The user's standing instructions and app notes: the host checks and keeps them.
  const [notes, setNotes] = useState<PilotNotes>(EMPTY_PILOT_NOTES);
  const [instructions, setInstructionsText] = useState('');
  const [noteText, setNoteText] = useState('');
  const [notesMessage, setNotesMessage] = useState<string | null>(null);
  useEffect(() => {
    void window.agentApi.flexPilotNotes().then((kept) => { setNotes(kept); setInstructionsText(kept.instructions); }).catch(() => undefined);
  }, []);
  const notesChanged = useCallback((result: { ok: true; notes: PilotNotes } | { ok: false; reason: string }, done: string) => {
    if (!result.ok) return setNotesMessage(result.reason);
    setNotes(result.notes);
    setNotesMessage(done);
    return true;
  }, []);
  const saveInstructions = useCallback(async () => {
    notesChanged(await window.agentApi.flexPilotSetInstructions(instructions), 'Saved.');
  }, [instructions, notesChanged]);
  const app = notesApp(form);
  const addNote = useCallback(async () => {
    if (!app) return;
    if (notesChanged(await window.agentApi.flexPilotAddAppNote(app, noteText), 'Note added.')) setNoteText('');
  }, [app, noteText, notesChanged]);
  const removeNote = useCallback(async (index: number) => {
    if (app) notesChanged(await window.agentApi.flexPilotRemoveAppNote(app, index), 'Note removed.');
  }, [app, notesChanged]);
  const resetNotes = useCallback(async () => {
    const result = await window.agentApi.flexPilotResetNotes();
    setNotes(result.notes);
    setInstructionsText('');
    setNotesMessage(result.summary);
  }, []);

  const replay = useCallback(async (id: string) => {
    try {
      const result = await window.agentApi.flexPilotReplay(id);
      setError(result.started ? null : result.reason);
    } catch (e) {
      setError(ipcErrorMessage(e, 'Flex Pilot could not plan that task again.'));
    }
  }, []);

  const clearHistory = useCallback(async () => {
    try {
      await window.agentApi.flexPilotClearHistory();
      setRecords([]);
    } catch (e) {
      setError(ipcErrorMessage(e, 'The history could not be cleared.'));
    }
  }, []);

  const change = useCallback((next: Partial<FlexPilotForm>) => {
    if (next.pace) paceStore.set(next.pace);
    setForm((current) => updateForm(current, next));
  }, []);

  const start = useCallback(async () => {
    const problem = formProblem(form);
    if (problem) return setError(problem);
    setError(null);
    try {
      const result = await window.agentApi.flexPilotStart(requestFromForm(form));
      if (!result.started) {
        // A refused spoken task leaves nothing to answer aloud.
        speakNext.current = false;
        setError(result.reason);
        checkReadiness();
      }
    } catch (e) {
      speakNext.current = false;
      setError(ipcErrorMessage(e, 'Flex Pilot could not start.'));
    }
  }, [form, checkReadiness]);

  const stop = useCallback(async () => {
    try {
      await window.agentApi.flexPilotStop();
    } catch (e) {
      setError(ipcErrorMessage(e, 'Flex Pilot could not stop.'));
    }
  }, []);

  const answer = useCallback(async (id: string, approved: boolean) => {
    try {
      const outcome = await window.agentApi.flexPilotAnswer(id, approved);
      if (outcome === 'stale') setError('That question no longer applies; the task moved on.');
    } catch (e) {
      setError(ipcErrorMessage(e, 'The answer did not reach Flex Pilot.'));
    }
  }, []);

  // Changing the task while it runs: the words go to the run the window shows, by its id.
  const [steerText, setSteerText] = useState('');
  const steer = useCallback(async () => {
    const id = panel.view?.id;
    const problem = steeringProblem(steerText);
    if (!id || problem) return setError(problem ?? 'Flex Pilot is not working on a task.');
    try {
      const result = await window.agentApi.flexPilotSteer(id, steerText);
      if (!result.ok) return setError(result.reason);
      setError(null);
      setSteerText('');
    } catch (e) {
      setError(ipcErrorMessage(e, 'The change did not reach Flex Pilot.'));
    }
  }, [panel.view?.id, steerText]);

  // Handing a finished run over to a chat: a new chat with the message in its box, not sent.
  const handoff = handoffPrompt(panel);
  const continueInChat = useCallback(() => {
    if (handoff) dispatchAppCommand({ type: 'start-task', prompt: handoff, worktree: false });
  }, [handoff]);

  // Speaking the task: the same dictation as every composer, into the task field. Flex Pilot
  // starts when the user stops talking; push-to-talk stays with the chat composer.
  const taskRef = useRef<HTMLTextAreaElement>(null);
  const running = isRunning(panel);
  const setTask = useCallback((task: string) => change({ task }), [change]);
  const dictation = useComposerDictation({ fieldRef: taskRef, value: form.task, setValue: setTask, pushToTalk: false, disabled: running });
  // The Flex Pilot shortcut, pressed in another app: open, aim at that app, and listen. While a run
  // goes on it only opens the dialog.
  const startListening = useRef<() => void>(() => undefined);
  startListening.current = () => {
    if (!running && !dictation.listening) void dictation.start();
  };
  useEffect(() => window.agentApi.onFlexPilotSummon((payload) => {
    onAttention();
    if (running) return;
    if (typeof payload.app === 'string' && payload.app) change({ app: payload.app });
    // Let the dialog mount before the microphone opens.
    if (payload.listen) window.setTimeout(() => startListening.current(), SUMMON_LISTEN_DELAY_MS);
  }), [onAttention, change, running]);
  const heard = useRef(false);
  useEffect(() => {
    if (dictation.listening) heard.current = true;
  }, [dictation.listening]);
  const problem = formProblem(form);
  useEffect(() => {
    if (!spokenTaskReady({ heard: heard.current, listening: dictation.listening, transcribing: dictation.strip.transcribing, running, problem })) return;
    heard.current = false;
    speakNext.current = true;
    void start();
  }, [dictation.listening, dictation.strip.transcribing, running, problem, start]);

  return { panel, form, change, problem, error, start, stop, answer, taskRef, dictation, steerText, setSteerText, steer, steerable: canSteer(panel), canContinueInChat: handoff !== null, continueInChat, history: historyRows(records, Date.now()), replay, clearHistory,
    problems: readiness?.items.filter((item) => !item.ok) ?? [], checkReadiness,
    notes: { instructions, setInstructions: setInstructionsText, saveInstructions, app, appNotes: appNotesOf(notes, app), noteText, setNoteText, addNote, removeNote, resetNotes, message: notesMessage } };
}

export type FlexPilotController = ReturnType<typeof useFlexPilot>;

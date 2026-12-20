import { useCallback, useEffect, useReducer, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import type { PilotHostEvent } from '@flexcrew/core/services/flexPilot/desktop/pilotController.js';
import { steeringProblem } from '@flexcrew/core/services/flexPilot/planner/steering.js';
import { PRACTICE_TASK, welcomeView } from '@flexcrew/core/services/flexPilot/session/welcome.js';
import type { PilotRunRecord } from '@flexcrew/core/services/flexPilot/history/runHistory.js';
import type { PilotRoutine } from '@flexcrew/core/services/flexPilot/routines/pilotRoutines.js';
import type { BookTask } from '@flexcrew/core/services/flexPilot/tasks/taskBook.js';
import type { PilotReadiness } from '@flexcrew/core/services/flexPilot/session/readiness.js';
import type { FlexPilotBarApi, FlexPilotSummon, FlexPilotUsage } from '../../../shared/types/flexPilotBar.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { getReadAloudPlayer } from '../lib/voice/readAloud.js';
import { bookRows, taskCostLine, usageLine, defaultRoutineName, routineRows, routineSteps, routineTask, isVoiceSwitchKey, voiceSwitch, voiceSwitchHint, answerProblem, canSteer, closesOnStart, spokenUpdate, handoffPrompt, historyRows, EMPTY_FORM, EMPTY_PANEL, formProblem, isRunning, reduceFlexPilot, requestFromForm, spokenTaskReady, statusLine, targetLabel, updateForm, type FlexPilotForm } from '../lib/flexPilot.js';
import { useComposerDictation } from './useComposerDictation.js';
import { createPersistedFlag } from '../lib/persistedFlag.js';
import { isMacPlatform } from '../lib/shortcuts/accelerator.js';

/** How long the bar has to show before a summon opens the microphone. */
const SUMMON_LISTEN_DELAY_MS = 250;
/** The bar's microphone mute, kept between openings: muted, the bar never listens. */
const micMuted = createPersistedFlag('flexcrew.flexPilot.micMuted.v1', false);
/** The first-run introduction was dismissed; it can be shown again from the footer. */
const welcomed = createPersistedFlag('flexcrew.flexPilot.welcomed.v1', false);
const MAC = isMacPlatform();

/**
 * The Flex Pilot bar: the run the host reports, the task for the next one, and the actions. The
 * host opens the bar (from the menu bar, the shortcut, the palette, or for a question) and says
 * which app it is aimed at; everything here goes through the bar's own scoped API.
 */
export function useFlexPilotBar(api: FlexPilotBarApi) {
  const [panel, dispatch] = useReducer(reduceFlexPilot, EMPTY_PANEL);
  /** The run started by speaking, whose updates are read aloud; set when the next run shows up. */
  const speakNext = useRef(false);
  const spokenRun = useRef<string | null>(null);
  const spokenCount = useRef(0);
  const [form, setForm] = useState<FlexPilotForm>(EMPTY_FORM);
  const [error, setError] = useState<string | null>(null);

  // Whether Flex Pilot can work here: checked when the bar starts, on demand, and after a refusal.
  const [readiness, setReadiness] = useState<PilotReadiness | null>(null);
  const checkReadiness = useCallback(() => {
    void api.readiness().then(setReadiness).catch(() => undefined);
  }, [api]);
  useEffect(checkReadiness, [checkReadiness]);

  // The first-run introduction: what it does, where screenshots go, what is missing, and practice.
  const introduced = useSyncExternalStore(welcomed.subscribe, welcomed.get);
  const [facts, setFacts] = useState<{ platform: string; memoryOn: boolean }>({ platform: 'darwin', memoryOn: false });
  useEffect(() => {
    void api.welcomeFacts().then(setFacts).catch(() => undefined);
  }, [api]);
  const openFix = useCallback((target: string) => {
    void api.openFix(target).catch(() => undefined);
  }, [api]);

  // Past runs: read when the bar starts and again when a run ends.
  const [records, setRecords] = useState<PilotRunRecord[]>([]);
  const loadHistory = useCallback(() => {
    void api.history().then(setRecords).catch(() => undefined);
  }, [api]);
  useEffect(loadHistory, [loadHistory]);

  // What Flex Pilot spent: read when the bar starts and again when a run ends.
  const [usage, setUsage] = useState<FlexPilotUsage | null>(null);
  const loadUsage = useCallback(() => {
    void api.usage().then(setUsage).catch(() => undefined);
  }, [api]);
  useEffect(loadUsage, [loadUsage]);

  // Tasks waiting to run: read when the bar starts, on every run event and after each change.
  const [book, setBook] = useState<readonly BookTask[]>([]);
  const loadBook = useCallback(() => {
    void api.tasks().then(setBook).catch(() => undefined);
  }, [api]);
  useEffect(loadBook, [loadBook]);

  // Saved routines: read when the bar starts and after each change.
  const [routines, setRoutines] = useState<PilotRoutine[]>([]);
  const loadRoutines = useCallback(() => {
    void api.routines().then(setRoutines).catch(() => undefined);
  }, [api]);
  useEffect(loadRoutines, [loadRoutines]);

  useEffect(() => {
    void api.state().then((view) => { if (view) dispatch({ type: 'state', view }); }).catch(() => undefined);
    return api.onEvent((event: PilotHostEvent) => {
      dispatch(event);
      // A task the user said aloud is answered aloud: its words, questions and how it ended.
      if (event.type === 'state' && speakNext.current && event.view.id !== spokenRun.current) {
        spokenRun.current = event.view.id;
        speakNext.current = false;
      }
      const spoken = spokenRun.current !== null ? spokenUpdate(event) : null;
      if (spoken) getReadAloudPlayer().toggle(`flex-pilot:${spokenRun.current}:${++spokenCount.current}`, spoken);
      if (event.type === 'finished' && event.id === spokenRun.current) spokenRun.current = null;
      if (event.type === 'finished') {
        loadHistory();
        loadUsage();
      }
      if (event.type === 'state' || event.type === 'finished' || event.type === 'task-suggested') loadBook();
    });
  }, [api, loadHistory, loadUsage, loadBook]);

  const change = useCallback((next: Partial<FlexPilotForm>) => setForm((current) => updateForm(current, next)), []);

  /** Start the form's task, or `task` in its place (a routine's `run <name>`) with the form's mode and app. */
  const begin = useCallback(async (spoken: boolean, task?: string) => {
    const asked = task === undefined ? form : { ...form, task };
    const problem = formProblem(asked);
    if (problem) return setError(problem);
    setError(null);
    try {
      const result = await api.start({ ...requestFromForm(asked), ...(spoken ? { spoken: true } : {}) });
      if (!result.started) {
        // A refused spoken task leaves nothing to answer aloud.
        speakNext.current = false;
        setError(result.reason);
        checkReadiness();
        return;
      }
      if (task === undefined) change({ task: '' });
      // Taking over needs the screen the bar would cover; the menu bar and the Crew still show the run.
      if (closesOnStart(asked)) void api.hide();
    } catch (e) {
      speakNext.current = false;
      setError(ipcErrorMessage(e, 'Flex Pilot could not start.'));
    }
  }, [api, form, change, checkReadiness]);
  const start = useCallback((spoken = false) => begin(spoken), [begin]);
  // Practice only plans (Plan only), on the whole screen: nothing is clicked or typed.
  const practice = useCallback(async () => {
    setError(null);
    try {
      const result = await api.start({ task: PRACTICE_TASK, mode: 'dry-run', app: null });
      if (!result.started) setError(result.reason);
    } catch (e) {
      setError(ipcErrorMessage(e, 'Flex Pilot could not start.'));
    }
  }, [api]);
  const runRoutine = useCallback((name: string) => begin(false, routineTask(name)), [begin]);

  // The task book: queue the words in the "later" box, start or remove a waiting task.
  const [laterText, setLaterText] = useState('');
  const queueLater = useCallback(async () => {
    try {
      const result = await api.queueTask({ ...requestFromForm({ ...form, task: laterText }) });
      const refused = 'started' in result ? !result.started && result.reason : !result.ok && result.reason;
      if (refused) return setError(refused);
      setError(null);
      setLaterText('');
      loadBook();
    } catch (e) {
      setError(ipcErrorMessage(e, 'The task could not be added.'));
    }
  }, [api, form, laterText, loadBook]);
  const startTask = useCallback(async (id: number) => {
    try {
      const { mode, app, driveConsent } = requestFromForm({ ...form, task: 'x' });
      const result = await api.startTask(id, { mode, app, driveConsent });
      setError(result.started ? null : result.reason);
      loadBook();
    } catch (e) {
      setError(ipcErrorMessage(e, 'Flex Pilot could not start that task.'));
    }
  }, [api, form, loadBook]);
  const removeTask = useCallback(async (id: number) => {
    try {
      const result = await api.removeTask(id);
      if (!result.ok) setError(result.reason);
      loadBook();
    } catch (e) {
      setError(ipcErrorMessage(e, 'The task could not be removed.'));
    }
  }, [api, loadBook]);

  // Saving the finished run as a routine: the host saves its own record of the steps, by the run's id.
  const offer = panel.routine;
  const [routineName, setRoutineName] = useState('');
  const [savedRun, setSavedRun] = useState<string | null>(null);
  useEffect(() => {
    if (offer) setRoutineName(defaultRoutineName(offer.request));
  }, [offer]);
  const saveRoutine = useCallback(async () => {
    const id = panel.view?.id;
    if (!id) return;
    try {
      const result = await api.saveRoutine(id, routineName);
      if (!result.ok) return setError(result.reason);
      setError(null);
      setRoutines(result.routines);
      setSavedRun(id);
    } catch (e) {
      setError(ipcErrorMessage(e, 'The routine could not be saved.'));
    }
  }, [api, panel.view?.id, routineName]);
  // Reviewing and renaming a saved routine: one row open at a time.
  const [openRoutine, setOpenRoutine] = useState<string | null>(null);
  const [routineRename, setRoutineRename] = useState('');
  const toggleRoutine = useCallback((name: string) => {
    setOpenRoutine((open) => (open === name ? null : name));
    setRoutineRename(name);
  }, []);
  const renameOpenRoutine = useCallback(async () => {
    if (!openRoutine) return;
    try {
      const result = await api.renameRoutine(openRoutine, routineRename);
      if (!result.ok) return setError(result.reason);
      setError(null);
      setRoutines(result.routines);
      setOpenRoutine(routineRename.trim().replace(/\s+/g, ' '));
    } catch (e) {
      setError(ipcErrorMessage(e, 'The routine could not be renamed.'));
    }
  }, [api, openRoutine, routineRename]);
  const removeRoutine = useCallback(async (name: string) => {
    try {
      const result = await api.removeRoutine(name);
      if (!result.ok) return setError(result.reason);
      setRoutines(result.routines);
    } catch (e) {
      setError(ipcErrorMessage(e, 'The routine could not be removed.'));
    }
  }, [api]);

  const stop = useCallback(async () => {
    try {
      await api.stop();
    } catch (e) {
      setError(ipcErrorMessage(e, 'Flex Pilot could not stop.'));
    }
  }, [api]);

  const answer = useCallback(async (id: string, approved: boolean) => {
    try {
      const outcome = await api.answer(id, approved);
      const problem = answerProblem(outcome);
      if (problem) setError(problem);
    } catch (e) {
      setError(ipcErrorMessage(e, 'The answer did not reach Flex Pilot.'));
    }
  }, [api]);

  // The user reads a question: its countdown stands still until they move away.
  const hold = useCallback((id: string, holding: boolean) => {
    void api.hold(id, holding).catch(() => undefined);
  }, [api]);

  // Changing the task while it runs: the words go to the run the bar shows, by its id.
  const [steerText, setSteerText] = useState('');
  const steer = useCallback(async () => {
    const id = panel.view?.id;
    const problem = steeringProblem(steerText);
    if (!id || problem) return setError(problem ?? 'Flex Pilot is not working on a task.');
    try {
      const result = await api.steer(id, steerText);
      if (!result.ok) return setError(result.reason);
      setError(null);
      setSteerText('');
    } catch (e) {
      setError(ipcErrorMessage(e, 'The change did not reach Flex Pilot.'));
    }
  }, [api, panel.view?.id, steerText]);

  const replay = useCallback(async (id: string) => {
    try {
      const result = await api.replay(id);
      setError(result.started ? null : result.reason);
    } catch (e) {
      setError(ipcErrorMessage(e, 'Flex Pilot could not plan that task again.'));
    }
  }, [api]);

  // Copying the run's answer: the user's click, through the bar's own copy route.
  const [copied, setCopied] = useState(false);
  useEffect(() => setCopied(false), [panel.answer]);
  const copyAnswer = useCallback(async () => {
    if (!panel.answer) return;
    try {
      setCopied(await api.copy(panel.answer));
    } catch (e) {
      setError(ipcErrorMessage(e, 'The answer could not be copied.'));
    }
  }, [api, panel.answer]);

  const clearHistory = useCallback(async () => {
    try {
      await api.clearHistory();
      setRecords([]);
    } catch (e) {
      setError(ipcErrorMessage(e, 'The history could not be cleared.'));
    }
  }, [api]);

  // Handing a finished run over to a chat: a new chat in FlexCrew with the message in its box, not sent.
  const handoff = handoffPrompt(panel);
  const continueInChat = useCallback(() => {
    if (handoff) void api.continueInChat(handoff).then(() => api.hide());
  }, [api, handoff]);

  // Speaking the task: the same dictation as every composer, into the task field. It stops by
  // itself at the end of one request (transcribed early, in the pause), and Flex Pilot starts.
  const taskRef = useRef<HTMLTextAreaElement>(null);
  const running = isRunning(panel);
  const setTask = useCallback((task: string) => change({ task }), [change]);
  const muted = useSyncExternalStore(micMuted.subscribe, micMuted.get);
  const dictation = useComposerDictation({ fieldRef: taskRef, value: form.task, setValue: setTask, pushToTalk: false, oneRequest: true, disabled: running || muted });

  // Opened from another app: aim at it and, from the shortcut, listen. A running task is left alone.
  const startListening = useRef<() => void>(() => undefined);
  startListening.current = () => {
    if (voiceSwitch({ listening: dictation.listening, muted, running }) === 'start') void dictation.start();
  };
  useEffect(() => api.onSummon((summon: FlexPilotSummon) => {
    setError(null);
    if (running) return;
    change({ app: summon.app ?? '' });
    taskRef.current?.focus();
    if (summon.listen) window.setTimeout(() => startListening.current(), SUMMON_LISTEN_DELAY_MS);
  }), [api, change, running]);

  const heard = useRef(false);
  useEffect(() => {
    if (dictation.listening) heard.current = true;
  }, [dictation.listening]);
  // Muting stops the microphone at once and drops what was not transcribed yet; nothing starts.
  const toggleMute = useCallback(() => {
    const next = !micMuted.get();
    if (next && dictation.listening) {
      heard.current = false;
      dictation.cancel();
    }
    micMuted.set(next);
  }, [dictation]);

  // ⌘D (Ctrl+D): talking goes back to typing with the words so far kept and nothing started, or
  // typing starts listening.
  const switchVoice = useCallback(() => {
    const action = voiceSwitch({ listening: dictation.listening, muted: micMuted.get(), running });
    if (action === 'stop') {
      heard.current = false;
      void dictation.finish().then(() => taskRef.current?.focus());
    } else if (action === 'start') void dictation.start();
  }, [dictation, running]);
  const voiceKey = useCallback((event: KeyboardEvent) => {
    if (!isVoiceSwitchKey(event, MAC)) return;
    event.preventDefault();
    switchVoice();
  }, [switchVoice]);

  const problem = formProblem(form);
  useEffect(() => {
    if (!spokenTaskReady({ heard: heard.current, listening: dictation.listening, transcribing: dictation.strip.transcribing, running, problem })) return;
    heard.current = false;
    speakNext.current = true;
    void start(true);
  }, [dictation.listening, dictation.strip.transcribing, running, problem, start]);

  return {
    panel, form, change, running, problem, error, status: statusLine(panel, problem), target: targetLabel(form), aimAtScreen: () => change({ app: '' }),
    start, stop, answer, hold, taskRef, dictation, muted, toggleMute, voiceKey, voiceHint: voiceSwitchHint(MAC), steerText, setSteerText, steer, steerable: canSteer(panel),
    canContinueInChat: handoff !== null, continueInChat, history: historyRows(records, Date.now()), replay, clearHistory,
    routineOffer: offer && savedRun !== panel.view?.id ? { steps: routineSteps(offer) } : null, routineSaved: savedRun !== null && savedRun === panel.view?.id,
    welcome: introduced ? null : welcomeView(readiness, facts.platform, facts.memoryOn), openFix, practice,
    dismissWelcome: () => welcomed.set(true), showWelcome: () => welcomed.set(false),
    book: bookRows(book), laterText, setLaterText, queueLater, startTask, removeTask,
    usage: usageLine(usage), taskCost: taskCostLine(usage, panel.view?.id), answerText: panel.answer, copyAnswer, copied,
    openRoutine, toggleRoutine, routineRename, setRoutineRename, renameOpenRoutine,
    routineName, setRoutineName, saveRoutine, routines: routineRows(routines), runRoutine, removeRoutine,
    problems: readiness?.items.filter((item) => !item.ok) ?? [], checkReadiness,
    hide: () => void api.hide(), openSettings: () => void api.openSettings().then(() => api.hide()),
  };
}

export type FlexPilotBarController = ReturnType<typeof useFlexPilotBar>;

import { useCallback, useEffect, useRef, useState } from 'react';
import type { SkillRecorderResult, SkillRecorderView } from '../../../shared/types/skillRecorder.js';
import { ipcErrorMessage } from '../lib/ipcError.js';
import { reviewProblem, skillNameOf } from '../lib/skillRecorder.js';
import { useComposerDictation } from './useComposerDictation.js';

const IDLE: SkillRecorderView = { phase: 'idle', elapsedMs: 0, frames: 0, notes: 0, currentApp: null, truncated: false };

/**
 * Record a skill: the recording state from the host, the note being typed, and the review step.
 * Nothing is saved until `save`, and a draft that is closed without saving is gone.
 */
export function useSkillRecorder(open: boolean) {
  const [view, setView] = useState<SkillRecorderView>(IDLE);
  const [draft, setDraft] = useState<string | null>(null);
  const [usedImages, setUsedImages] = useState(true);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [savedPath, setSavedPath] = useState<string | null>(null);
  const noteRef = useRef<HTMLTextAreaElement>(null);
  // Narration by voice uses the same dictation as every composer; the note field is its target.
  const dictation = useComposerDictation({ fieldRef: noteRef, value: note, setValue: setNote, pushToTalk: false, disabled: view.phase !== 'recording' });

  useEffect(() => {
    if (!open) return;
    void window.agentApi.skillRecorderState().then(setView).catch(() => undefined);
    const offState = window.agentApi.onSkillRecorderState(setView);
    const offResult = window.agentApi.onSkillRecorderResult((result: SkillRecorderResult) => {
      if (result.ok) {
        setDraft(result.draft.content);
        setUsedImages(result.usedImages);
        setError(null);
      } else {
        setError(result.message);
      }
    });
    return () => { offState(); offResult(); };
  }, [open]);

  const start = useCallback(async () => {
    setError(null);
    setDraft(null);
    setSavedPath(null);
    try {
      const result = await window.agentApi.skillRecorderStart();
      if (!result.ok) setError(result.message);
    } catch (e) {
      setError(ipcErrorMessage(e, 'Something went wrong.'));
    }
  }, []);

  const sendNote = useCallback(async () => {
    const text = note.trim();
    if (!text) return;
    setNote('');
    await window.agentApi.skillRecorderNarrate(text).catch(() => false);
  }, [note]);

  const stop = useCallback(async () => {
    // The last spoken phrase and any unsent note are part of the narration, so send them before ending.
    const pending = (await dictation.finish()).trim();
    if (pending) {
      setNote('');
      await window.agentApi.skillRecorderNarrate(pending).catch(() => false);
    }
    await window.agentApi.skillRecorderStop().catch(e => setError(ipcErrorMessage(e, 'Something went wrong.')));
  }, [dictation]);

  const cancel = useCallback(() => {
    void window.agentApi.skillRecorderCancel();
    setDraft(null);
    setNote('');
    setError(null);
  }, []);

  const save = useCallback(async () => {
    if (draft === null) return;
    const result = await window.agentApi.skillRecorderSave(skillNameOf(draft), draft).catch(e => ({ saved: false as const, reason: 'error' as const, message: ipcErrorMessage(e, 'Something went wrong.') }));
    if (result.saved) {
      setSavedPath(result.path);
      setDraft(null);
      setError(null);
    } else {
      setError(result.message);
    }
  }, [draft]);

  return {
    view, noteRef, dictation, draft, setDraft, usedImages, note, setNote, error, savedPath,
    problem: draft === null ? null : reviewProblem(draft),
    start, sendNote, stop, cancel, save,
    discardDraft: () => { setDraft(null); setError(null); },
  };
}

export type SkillRecorderController = ReturnType<typeof useSkillRecorder>;

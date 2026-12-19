import { useCallback, useEffect, useState } from 'react';
import { EMPTY_PILOT_NOTES, type NotesChange, type PilotNotes } from '@flexcrew/core/services/flexPilot/notes/pilotNotes.js';
import { ipcErrorMessage } from '../lib/ipcError.js';

/**
 * Flex Pilot's standing instructions and per-app notes, for Settings. The host checks and keeps
 * them (secrets are refused there); this only shows what it kept and says what happened.
 */
export function useFlexPilotNotes() {
  const [notes, setNotes] = useState<PilotNotes>(EMPTY_PILOT_NOTES);
  const [instructions, setInstructions] = useState('');
  const [noteApp, setNoteApp] = useState('');
  const [noteText, setNoteText] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    void window.agentApi.flexPilotNotes().then((kept) => { setNotes(kept); setInstructions(kept.instructions); }).catch(() => undefined);
  }, []);

  /** Show what the host kept, or why it refused; true when the change was kept. */
  const apply = useCallback(async (change: () => Promise<NotesChange>, done: string): Promise<boolean> => {
    try {
      const result = await change();
      if (!result.ok) {
        setMessage(result.reason);
        return false;
      }
      setNotes(result.notes);
      setMessage(done);
      return true;
    } catch (e) {
      setMessage(ipcErrorMessage(e, 'Flex Pilot could not save that.'));
      return false;
    }
  }, []);

  const saveInstructions = useCallback(() => apply(() => window.agentApi.flexPilotSetInstructions(instructions), 'Instructions saved.'), [apply, instructions]);
  const addNote = useCallback(async () => {
    if (await apply(() => window.agentApi.flexPilotAddAppNote(noteApp, noteText), `Note added for ${noteApp.trim()}.`)) setNoteText('');
  }, [apply, noteApp, noteText]);
  const removeNote = useCallback((app: string, index: number) => apply(() => window.agentApi.flexPilotRemoveAppNote(app, index), 'Note removed.'), [apply]);
  const resetNotes = useCallback(async () => {
    try {
      const result = await window.agentApi.flexPilotResetNotes();
      setNotes(result.notes);
      setInstructions('');
      setMessage(result.summary);
    } catch (e) {
      setMessage(ipcErrorMessage(e, 'The notes could not be cleared.'));
    }
  }, []);

  return {
    instructions, setInstructions, saveInstructions, instructionsChanged: instructions !== notes.instructions,
    apps: notes.apps, noteApp, setNoteApp, noteText, setNoteText, canAddNote: !!noteApp.trim() && !!noteText.trim(), addNote, removeNote,
    canReset: !!notes.instructions || notes.apps.length > 0, resetNotes, message,
  };
}

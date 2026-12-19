import { NotebookPen, X } from 'lucide-react';
import { Button } from '@lablnet/ui';
import { useFlexPilotNotes } from '../../hooks/useFlexPilotNotes.js';
import { SettingsCard } from './SettingsCard.js';
import { settingsInputClass } from './ProviderSettings.js';

/** Flex Pilot's instructions and app notes in Settings. Markup only. */
export function FlexPilotNotesPanel() {
  const notes = useFlexPilotNotes();
  return (
    <div className="mt-4">
      <SettingsCard icon={NotebookPen} title="Your instructions and app notes"
        description="Flex Pilot reads your instructions in every task, and an app's notes only when it works in that app. They never override its safety rules, and passwords or keys are refused."
        action={<Button variant="outline" size="sm" disabled={!notes.canReset} onClick={() => void notes.resetNotes()}>Clear all</Button>}>
        <div className="space-y-3 p-5">
          <label htmlFor="flex-pilot-instructions" className="text-sm font-medium text-white">Instructions for every task</label>
          <textarea id="flex-pilot-instructions" rows={3} className={settingsInputClass} placeholder="For example: use my work account; write in British English."
            value={notes.instructions} onChange={(event) => notes.setInstructions(event.target.value)} />
          <div className="flex justify-end">
            <Button size="sm" disabled={!notes.instructionsChanged} onClick={() => void notes.saveInstructions()}>Save instructions</Button>
          </div>
        </div>
        <div className="space-y-3 p-5">
          <h4 className="m-0 text-sm font-medium text-white">Notes for one app</h4>
          {notes.apps.length === 0 && <p className="m-0 text-xs text-muted-foreground">No app notes yet.</p>}
          {notes.apps.map((entry) => (
            <div key={entry.app} className="space-y-1">
              <p className="m-0 truncate text-xs font-medium text-white" title={entry.app}>{entry.app}</p>
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {entry.notes.map((note, index) => (
                  <li key={`${index}-${note}`} className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                    <span className="min-w-0 flex-1 break-words">{note}</span>
                    <button type="button" aria-label={`Remove this note for ${entry.app}`} onClick={() => void notes.removeNote(entry.app, index)} className="shrink-0 cursor-pointer text-subtle hover:text-white"><X size={12} /></button>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <form className="flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void notes.addNote(); }}>
            <input aria-label="App name" placeholder="App, for example Notes" value={notes.noteApp} onChange={(event) => notes.setNoteApp(event.target.value)} className={`${settingsInputClass} !w-40 flex-none`} />
            <input aria-label="Note for that app" placeholder="A note for that app" value={notes.noteText} onChange={(event) => notes.setNoteText(event.target.value)} className={`${settingsInputClass} min-w-0 flex-1 basis-48`} />
            <Button type="submit" size="sm" disabled={!notes.canAddNote}>Add note</Button>
          </form>
          {notes.message && <p role="status" className="m-0 text-xs text-muted-foreground">{notes.message}</p>}
        </div>
      </SettingsCard>
    </div>
  );
}

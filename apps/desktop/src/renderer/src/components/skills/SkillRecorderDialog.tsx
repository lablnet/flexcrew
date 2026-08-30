import { Circle, Square } from 'lucide-react';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@lablnet/ui';
import type { SkillRecorderController } from '../../hooks/useSkillRecorder.js';
import { recordingStatus } from '../../lib/skillRecorder.js';
import { VoiceInputButton } from '../chat/attachments/VoiceInputButton.js';
import { DictationStatusStrip } from '../chat/attachments/DictationStatusStrip.js';

const button = 'inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-white/[0.08] bg-white/[0.03] px-3 text-xs text-white transition hover:bg-white/[0.08] disabled:cursor-default disabled:opacity-40';
const primary = `${button} !border-brand/40 !bg-brand/20`;
const field = 'w-full rounded-lg border border-white/10 bg-surface-input px-2.5 py-1.5 text-xs text-white outline-none focus:border-brand/50';

/** Record a skill: do the task while saying what you do, review the draft, then save it. Markup only. */
export function SkillRecorderDialog({ open, recorder, onClose }: { open: boolean; recorder: SkillRecorderController; onClose: () => void }) {
  if (!open) return null;
  const { view, draft, problem, error, savedPath } = recorder;
  const recording = view.phase === 'recording';
  const drafting = view.phase === 'drafting';
  const close = () => {
    // Closing while recording ends it and drops what was captured: nothing is kept without a decision.
    if (recording || drafting) recorder.cancel();
    onClose();
  };
  return (
    <Dialog open onOpenChange={next => !next && close()}>
      <DialogContent aria-label="Record a skill" className="!max-w-[min(94vw,720px)] w-[94vw] !p-0 overflow-hidden flex max-h-[86vh] flex-col gap-0 bg-surface-sidebar border-white/10 text-white shadow-2xl">
        <div className="shrink-0 border-b border-white/[0.08] px-4 py-3">
          <DialogTitle className="m-0 text-sm font-semibold text-white">Record a skill</DialogTitle>
          <DialogDescription className="m-0 mt-0.5 text-[11px] text-subtle">
            Do the task on your computer and say what you are doing. FlexCrew takes screenshots of the window in front and keeps the apps you block, password managers and settings out. Avoid pages that show passwords or personal data. The recording stays in memory and is deleted as soon as the draft is written; nothing is saved until you press Save.
          </DialogDescription>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto p-4">
          {error && <p role="alert" className="m-0 mb-3 text-xs text-amber-300">{error}</p>}
          {savedPath && <p role="status" className="m-0 mb-3 text-xs text-emerald-300">Saved to {savedPath}. Use /reload-plugins to load it in a running chat.</p>}

          {draft !== null ? (
            <div className="flex flex-col gap-2">
              <p className="m-0 text-xs text-subtle">
                Review the draft and fix anything that is wrong or private.
                {!recorder.usedImages && ' The model could not read screenshots, so it used your narration and the window titles only.'}
              </p>
              <textarea aria-label="Skill text" value={draft} onChange={event => recorder.setDraft(event.target.value)} spellCheck={false} className={`${field} min-h-[300px] font-mono leading-relaxed`} />
              {problem && <p role="status" className="m-0 text-xs text-amber-300">{problem}</p>}
              <div className="flex justify-end gap-2">
                <button type="button" onClick={recorder.discardDraft} className={button}>Discard</button>
                <button type="button" onClick={() => void recorder.save()} disabled={!!problem} className={primary}>Save skill</button>
              </div>
            </div>
          ) : recording ? (
            <div className="flex flex-col gap-3">
              <p role="status" className="m-0 flex items-center gap-2 text-xs text-white"><Circle size={10} className="fill-red-500 text-red-500" />{recordingStatus(view)}</p>
              <DictationStatusStrip {...recorder.dictation.strip} />
              <div className="flex items-start gap-2">
                <textarea
                  ref={recorder.noteRef}
                  aria-label="Say or type what you are doing"
                  placeholder="Say or type what you are doing and why. Enter adds it."
                  value={recorder.note}
                  rows={2}
                  onChange={event => recorder.setNote(event.target.value)}
                  onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); void recorder.sendNote(); } }}
                  className={`${field} resize-none`}
                />
                <VoiceInputButton {...recorder.dictation.button} />
              </div>
              <div className="flex justify-end gap-2">
                <button type="button" onClick={recorder.cancel} className={button}>Cancel</button>
                <button type="button" onClick={() => void recorder.stop()} className={primary}><Square size={12} />Done, write the skill</button>
              </div>
            </div>
          ) : drafting ? (
            <p role="status" className="m-0 text-xs text-subtle">{recordingStatus(view)}</p>
          ) : (
            <div className="flex flex-col items-start gap-2">
              <p className="m-0 text-xs text-subtle">Recording ends by itself after 15 minutes. A red pill at the top of the screen shows while it runs, with a Done button.</p>
              <button type="button" onClick={() => void recorder.start()} className={primary}><Circle size={12} className="fill-red-500 text-red-500" />Start recording</button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

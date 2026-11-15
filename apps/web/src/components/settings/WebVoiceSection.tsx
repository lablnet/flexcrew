import { AudioLines, Mic, Volume2 } from 'lucide-react';
import { usePersistedFlag } from '@flexcrew/ui';
import { MicTestPanel } from '../voice/MicTestPanel.js';

/** Settings → Voice: browser dictation, read-aloud TTS and the microphone test. */
export function WebVoiceSection() {
  const [dictationEnabled, setDictationEnabled] = usePersistedFlag('flexcrew.web.voice.dictation', true);
  const [readAloudEnabled, setReadAloudEnabled] = usePersistedFlag('flexcrew.web.voice.readAloud', true);

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <div className="rounded-2xl bg-brand/10 p-3 ring-1 ring-brand/20">
          <AudioLines className="h-6 w-6 text-brand-lighter" />
        </div>
        <div>
          <h2 className="m-0 text-xl font-semibold text-white">Voice</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Dictation and read-aloud in your browser using Web Speech.
          </p>
        </div>
      </div>

      <section className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02] px-5">
        <label className="flex cursor-pointer items-center justify-between gap-4 py-4">
          <span className="flex items-center gap-2.5 text-sm font-medium text-white">
            <Mic className="h-4 w-4 text-subtle" />
            <span>
              Voice dictation in composer
              <span className="block text-xs font-normal text-muted-foreground">Show microphone button to dictate prompts directly into the message box.</span>
            </span>
          </span>
          <input type="checkbox" checked={dictationEnabled} onChange={(e) => setDictationEnabled(e.target.checked)} className="h-4 w-4 accent-brand" />
        </label>

        <label className="flex cursor-pointer items-center justify-between gap-4 py-4">
          <span className="flex items-center gap-2.5 text-sm font-medium text-white">
            <Volume2 className="h-4 w-4 text-subtle" />
            <span>
              Read aloud on assistant messages
              <span className="block text-xs font-normal text-muted-foreground">Enable the speaker button on replies to listen using browser TTS.</span>
            </span>
          </span>
          <input type="checkbox" checked={readAloudEnabled} onChange={(e) => setReadAloudEnabled(e.target.checked)} className="h-4 w-4 accent-brand" />
        </label>

        <MicTestPanel />
      </section>
    </div>
  );
}

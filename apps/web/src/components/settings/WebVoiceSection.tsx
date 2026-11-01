import { AudioLines, Mic, Volume2 } from 'lucide-react';
import { SegmentedControl, usePersistedFlag } from '@flexcrew/ui';
import { useState } from 'react';
import { MicTestPanel } from '../voice/MicTestPanel.js';

type VoiceEnginePref = 'auto' | 'browser' | 'openai' | 'gemini';

const ENGINES: ReadonlyArray<readonly [VoiceEnginePref, string]> = [
  ['auto', 'Smart Auto'],
  ['browser', 'Browser Web Speech'],
  ['openai', 'OpenAI Realtime'],
  ['gemini', 'Gemini Live'],
];

/** Settings → Voice: browser dictation, read-aloud TTS, and BYOK live call preferences. */
export function WebVoiceSection() {
  const [dictationEnabled, setDictationEnabled] = usePersistedFlag('flexcrew.web.voice.dictation', true);
  const [readAloudEnabled, setReadAloudEnabled] = usePersistedFlag('flexcrew.web.voice.readAloud', true);
  const [engine, setEngine] = useState<VoiceEnginePref>(() => {
    try {
      const saved = window.localStorage.getItem('flexcrew.web.voice.engine');
      return saved === 'browser' || saved === 'openai' || saved === 'gemini' ? saved : 'auto';
    } catch { return 'auto'; }
  });

  const changeEngine = (next: VoiceEnginePref) => {
    setEngine(next);
    try { window.localStorage.setItem('flexcrew.web.voice.engine', next); } catch { /* ignore */ }
  };

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <div className="rounded-2xl bg-brand/10 p-3 ring-1 ring-brand/20">
          <AudioLines className="h-6 w-6 text-brand-lighter" />
        </div>
        <div>
          <h2 className="m-0 text-xl font-semibold text-white">Voice</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Dictation, read-aloud, and interactive voice calls in your browser using Web Speech or your BYOK provider keys.
          </p>
        </div>
      </div>

      <section className="divide-y divide-white/[0.06] overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02] px-5">
        <div className="flex flex-wrap items-center justify-between gap-4 py-4">
          <div>
            <p className="m-0 text-sm font-medium text-white">Voice engine</p>
            <p className="m-0 mt-0.5 text-xs text-muted-foreground">Smart Auto pairs OpenAI/Gemini chat models with live voice or falls back to browser speech.</p>
          </div>
          <SegmentedControl label="Voice engine" value={engine} options={ENGINES} onChange={changeEngine} />
        </div>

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

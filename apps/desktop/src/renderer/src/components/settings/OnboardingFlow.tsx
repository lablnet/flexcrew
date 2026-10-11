import { useRef, useState } from 'react';
import { Button } from '@lablnet/ui';
import { Check, MessageSquare, Plug, Sparkles } from 'lucide-react';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { LocalAgentsPanel } from './LocalAgentsPanel.js';
import { ProviderSettings, type ProviderSettingsHandle } from './ProviderSettings.js';
import { InlineError, SkeletonList } from '@flexcrew/ui';
import { useOnboardingSteps } from '../../hooks/useOnboardingSteps.js';
import { ChatNamingSetup } from './ChatNamingSetup.js';
import { dispatchAppCommand } from '../../lib/appCommands.js';
import { cn } from '@lablnet/ui';

const FIRST_PROMPTS = ['Summarize what you can help me with', 'Explain this project to me', 'Plan my week'];

interface OnboardingFlowProps {
  snapshot: SettingsSnapshot | null;
  error: string;
  processing: boolean;
  onSaved: (snapshot: SettingsSnapshot) => void;
  onReload: () => void;
  /** Leaves onboarding. */
  onClose: () => void;
}

/** First-run flow: welcome → connect a model → try a first prompt. Skippable at every step. */
export function OnboardingFlow({ snapshot, error, processing, onSaved, onReload, onClose }: OnboardingFlowProps) {
  const flow = useOnboardingSteps();
  const providers = useRef<ProviderSettingsHandle>(null);
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [saveError, setSaveError] = useState('');

  const saveAndContinue = async () => {
    setSaving(true); setSaveError('');
    try {
      if (await providers.current?.saveAll()) flow.next();
      else setSaveError('Save at least one provider with an enabled model to continue. Check the highlighted provider for errors.');
    } catch (e) {
      setSaveError(e instanceof Error ? e.message : 'Could not save providers. Your drafts are still available.');
    } finally { setSaving(false); }
  };
  const finish = (prompt?: string) => {
    onClose();
    // Let the app mount before filling the composer.
    if (prompt) window.setTimeout(() => dispatchAppCommand({ type: 'prefill-composer', text: prompt }), 200);
  };

  return (
    <div className="flex h-full min-h-0 flex-col bg-surface-sidebar p-2" role="region" aria-label="Welcome to FlexCrew">
      <main className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-surface-canvas">
        <div className="app-drag flex items-center justify-between px-8 pt-10">
          <ol className="m-0 flex list-none items-center gap-2 p-0" aria-label={`Step ${flow.index + 1} of ${flow.total}`}>
            {Array.from({ length: flow.total }, (_, i) => (
              <li key={i} aria-current={i === flow.index ? 'step' : undefined} className={cn('h-1.5 rounded-full transition-all', i === flow.index ? 'w-8 bg-brand' : i < flow.index ? 'w-4 bg-brand/50' : 'w-4 bg-white/10')} />
            ))}
          </ol>
          <button type="button" onClick={() => finish()} className="cursor-pointer rounded-lg border-0 bg-transparent px-2 py-1 text-sm text-subtle transition hover:text-white">Skip setup</button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-8 pb-8 pt-8">
          <div className="mx-auto w-full max-w-2xl">
            {flow.step === 'welcome' && (
              <div className="py-8 text-center">
                <h1 className="m-0 text-3xl font-semibold text-white">Welcome to FlexCrew</h1>
                <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-subtle">Your AI crew for chat, documents, code, data and design. Connect a model, choose your preferences, and you’re ready.</p>
                <ul className="mx-auto mt-8 grid max-w-md list-none gap-3 p-0 text-left">
                  {[[Plug, 'Connect a model', 'Use an installed agent, an API key, or Ollama.'], [MessageSquare, 'Try a first prompt', 'Start a chat and see it work.'], [Sparkles, 'Make it yours', 'Themes, shortcuts and connectors live in Settings.']].map(([Icon, title, text]: any) => (
                    <li key={title} className="flex items-start gap-3 rounded-xl border border-white/[0.08] p-3.5">
                      <Icon className="mt-0.5 h-4 w-4 shrink-0 text-brand-lighter" />
                      <div><p className="m-0 text-sm font-medium text-white">{title}</p><p className="m-0 mt-0.5 text-xs text-subtle">{text}</p></div>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {flow.step === 'connect' && (
              <div>
                <h1 className="m-0 text-2xl font-semibold text-white">Connect a model</h1>
                <p className="mb-6 mt-2 text-sm text-subtle">Pick an installed agent, add an API provider, or use Ollama. You can change this anytime in Settings.</p>
                {error && <InlineError title="Couldn’t load settings" message={error} onRetry={onReload} />}
                {!snapshot && !error && <SkeletonList rows={3} rowClassName="h-24" label="Loading providers" />}
                {snapshot && (
                  <>
                    <LocalAgentsPanel snapshot={snapshot} disabled={processing || saving || dirty} onConnect={next => { onSaved(next); flow.next(); }} />
                    <ProviderSettings ref={providers} snapshot={snapshot} onboarding disabled={processing || saving} onDirty={setDirty} onSaved={onSaved} />
                  </>
                )}
                {saveError && <div className="mt-4"><InlineError title="Can’t continue yet" message={saveError} /></div>}
              </div>
            )}

            {flow.step === 'preferences' && snapshot && <ChatNamingSetup snapshot={snapshot} onSaved={onSaved} onContinue={flow.next} disabled={processing || saving} />}
            {flow.step === 'try' && (
              <div className="py-8 text-center">
                <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-emerald-500/15"><Check className="h-6 w-6 text-emerald-400" /></div>
                <h1 className="m-0 text-2xl font-semibold text-white">You’re all set</h1>
                <p className="mx-auto mt-2 max-w-md text-sm text-subtle">Start with one of these, or just ask anything.</p>
                <div className="mt-6 flex flex-wrap justify-center gap-2">
                  {FIRST_PROMPTS.map(text => (
                    <button key={text} type="button" onClick={() => finish(text)}
                      className="cursor-pointer rounded-full border border-white/10 bg-transparent px-4 py-2 text-sm text-subtle-light transition hover:bg-white/[0.06] hover:text-white">{text}</button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-white/[0.06] px-8 py-3">
          <div>{flow.index > 0 && flow.step !== 'try' && <Button variant="outline" disabled={saving} onClick={flow.back}>Back</Button>}</div>
          <div className="flex gap-2">
            {flow.step === 'welcome' && <Button variant="primary" onClick={flow.next}>Get started</Button>}
            {flow.step === 'connect' && <Button variant="primary" disabled={saving || processing || !snapshot} onClick={() => void saveAndContinue()}>{saving ? 'Saving…' : 'Save and continue'}</Button>}
            {flow.step === 'try' && <Button variant="primary" onClick={() => finish()}>Start using FlexCrew</Button>}
          </div>
        </div>
      </main>
    </div>
  );
}

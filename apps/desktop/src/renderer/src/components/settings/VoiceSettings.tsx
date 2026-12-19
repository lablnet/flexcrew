import { AudioLines, Camera, CheckCircle2, Mic, Monitor, Phone, Settings2, Volume2, Zap } from 'lucide-react';
import { Button, cn } from '@lablnet/ui';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { useVoiceSettings } from '../../hooks/useVoiceSettings.js';
import { dispatchAppCommand } from '../../lib/appCommands.js';
import { CALL_SUMMARY_SETTING, CHAT_ANNOUNCE_SETTING, dictationLanguageOptions, optionLabel, GROQ_KEY_SETTING, WHISPER_SERVER_SETTING } from '../../lib/voice/voiceSettingsView.js';
import { OfflineVoiceModelsCard } from './OfflineVoiceModelsCard.js';
import { SettingsSwitch } from './ModelList.js';
import { settingsInputClass } from './ProviderSettings.js';
import { ShortcutField } from './ShortcutField.js';
import { MicTestPanel } from './MicTestPanel.js';
import { ChoiceCards, HelpNote, SettingsCard, SettingsPageHeader, SettingsRow, SettingsSaveBar } from './SettingsCard.js';

interface VoiceSettingsProps {
  snapshot: SettingsSnapshot;
  disabled?: boolean;
  onSaved: (snapshot: SettingsSnapshot) => void;
  onDirty: (dirty: boolean) => void;
}

const TONE_CLASS = { ok: 'text-emerald-300', warn: 'text-amber-300', info: 'text-subtle' } as const;

/**
 * Settings → Voice, written for non-technical users: what voice can do, whether it's ready,
 * and the few choices most people care about. Engine/backend details sit under "Advanced".
 * Purely presentational; state and IPC live in `useVoiceSettings`.
 */
export function VoiceSettings({ snapshot, disabled, onSaved, onDirty }: VoiceSettingsProps) {
  const vm = useVoiceSettings({ snapshot, onSaved, onDirty });
  const locked = vm.busy || disabled;

  return (
    <div className="space-y-6">
      <SettingsPageHeader icon={AudioLines} title="Voice">
        Talk to FlexCrew instead of typing. Everything here is optional, and the defaults work for most people.
      </SettingsPageHeader>

      <HelpNote>
        <p className="m-0 mb-2 font-medium text-white">Three ways to use your voice</p>
        <ul className="m-0 list-none space-y-2 p-0">
          <li className="flex gap-2">
            <Mic className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-lighter" />
            <span><strong className="text-white">Dictation</strong>: click the microphone in any message box (or hold your shortcut) and speak. Your words are typed for you; you check them and press send.</span>
          </li>
          <li className="flex gap-2">
            <Phone className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-lighter" />
            <span><strong className="text-white">Voice call</strong>: click the phone button to have a spoken conversation. FlexCrew listens, answers out loud and can still do tasks, asking you first before anything risky. Press Interrupt to cut in while it’s talking.</span>
          </li>
          <li className="flex gap-2">
            <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-lighter" />
            <span><strong className="text-white">Live voice</strong>: a faster kind of call from OpenAI or Google Gemini that feels like a phone call. You can interrupt it mid-sentence.</span>
          </li>
        </ul>
      </HelpNote>

      {vm.backendWarnings.length > 0 && (
        <div role="alert" className="space-y-1 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-3 text-xs text-amber-300">
          {vm.backendWarnings.map((warning) => (
            <p key={warning} className="m-0">{warning}</p>
          ))}
        </div>
      )}

      <SettingsCard
        icon={CheckCircle2}
        title="Is voice ready?"
        description="A quick check of what works right now with your current model and keys."
      >
        <dl className="m-0 grid gap-px bg-white/[0.06] sm:grid-cols-2">
          {vm.statusRows.map((row) => (
            <div key={row.id} className="flex items-center justify-between gap-3 bg-surface-canvas px-5 py-3">
              <div className="min-w-0">
                <dt className="text-xs text-subtle">{row.label}</dt>
                <dd className={cn('m-0 text-sm', TONE_CLASS[row.tone])}>{row.value}</dd>
              </div>
              {row.id === 'microphone' && row.tone === 'warn' && vm.permissions?.microphone !== 'denied' && (
                <Button variant="secondary" size="sm" disabled={disabled} onClick={() => void vm.requestPermission('microphone')}>
                  Allow
                </Button>
              )}
            </div>
          ))}
        </dl>
      </SettingsCard>

      <fieldset disabled={locked} className="m-0 min-w-0 space-y-6 border-0 p-0">
        <SettingsCard icon={Mic} title="Your microphone" description="Which microphone to use and what language you speak.">
          <SettingsRow label="Microphone" htmlFor="setting-voiceInputDeviceId" stacked>
            <select
              id="setting-voiceInputDeviceId"
              className={settingsInputClass}
              value={vm.draft.voiceInputDeviceId}
              onChange={(e) => vm.update('voiceInputDeviceId', e.target.value)}
            >
              <option value="">Same as my computer’s default</option>
              {vm.audioInputs.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>{d.label}</option>
              ))}
            </select>
          </SettingsRow>
          <SettingsRow
            label="Test your microphone"
            description="Checks that FlexCrew can hear and understand you with the microphone selected above. It uses your saved speech service and language."
            stacked
          >
            <MicTestPanel deviceId={vm.draft.voiceInputDeviceId} disabled={locked} />
          </SettingsRow>
          <SettingsRow
            label="Language you speak"
            description="Picking your language makes dictation more accurate. “Detect automatically” works well for most languages."
            htmlFor="setting-voiceDictationLanguage"
            stacked
          >
            <select
              id="setting-voiceDictationLanguage"
              className={settingsInputClass}
              value={vm.draft.voiceDictationLanguage}
              onChange={(e) => vm.update('voiceDictationLanguage', e.target.value)}
            >
              {dictationLanguageOptions(vm.draft.voiceDictationLanguage).map((o) => (
                <option key={o.value || 'auto'} value={o.value}>{o.label}</option>
              ))}
            </select>
          </SettingsRow>
          <SettingsRow
            label="Hold-to-talk shortcut"
            description="Hold these keys while you speak, then let go. Your words appear in the message box you’re typing in."
            htmlFor="setting-voicePushToTalkKey"
          >
            <ShortcutField
              id="setting-voicePushToTalkKey"
              value={vm.draft.voicePushToTalkKey}
              onChange={(value) => vm.update('voicePushToTalkKey', value)}
              requireModifier
              clearable
              disabled={locked}
            />
          </SettingsRow>
        </SettingsCard>

        <SettingsCard icon={Phone} title="Voice calls" description="Choose what answers you when you start a voice call.">
          <div className="space-y-4 p-5">
            <ChoiceCards
              name="Voice call type"
              value={vm.draft.voiceCallEngine}
              options={vm.choices.callEngines}
              disabled={locked}
              onChange={(value) => vm.update('voiceCallEngine', value)}
            />
            {vm.draft.voiceCallEngine === 'pinned' && (
              <div className="space-y-2">
                <p className="m-0 text-sm font-medium text-white">Live voice from</p>
                <ChoiceCards
                  name="Live voice provider"
                  value={vm.draft.voicePinnedProvider}
                  options={vm.choices.liveProviders}
                  disabled={locked}
                  onChange={(value) => vm.update('voicePinnedProvider', value)}
                />
              </div>
            )}
            {!vm.liveVoiceAvailable && (
              <HelpNote>
                Live voice needs an OpenAI or Google API key. Without one, calls still work: your chat model listens and answers out loud.{' '}
                <button
                  type="button"
                  className="cursor-pointer border-0 bg-transparent p-0 text-xs text-brand-lighter underline hover:text-brand-lightest"
                  onClick={() => dispatchAppCommand({ type: 'open-settings', section: 'providers' })}
                >
                  Add a key in Models &amp; providers
                </button>
              </HelpNote>
            )}
          </div>
          <SettingsRow
            label="Interrupt by talking (headphones)"
            description="Turn this on only if you use headphones: then you can cut in just by starting to talk. Leave it off on speakers. The mic pauses while FlexCrew talks so it can’t hear itself, and you cut in with Interrupt or Space. Live voice calls always let you interrupt by talking."
          >
            <SettingsSwitch
              checked={!!vm.draft.voiceInterruptBySpeaking}
              disabled={locked}
              label="Interrupt by talking (headphones)"
              onChange={(checked) => vm.update('voiceInterruptBySpeaking', checked)}
            />
          </SettingsRow>
          <SettingsRow label={CALL_SUMMARY_SETTING.label} description={CALL_SUMMARY_SETTING.description}>
            <SettingsSwitch
              checked={vm.callSummaryEnabled}
              disabled={locked}
              label={CALL_SUMMARY_SETTING.label}
              onChange={(checked) => vm.update('voiceCallSummary', checked)}
            />
          </SettingsRow>
          <SettingsRow label={CHAT_ANNOUNCE_SETTING.label} description={CHAT_ANNOUNCE_SETTING.description}>
            <SettingsSwitch
              checked={vm.announceChatsEnabled}
              disabled={locked}
              label={CHAT_ANNOUNCE_SETTING.label}
              onChange={(checked) => vm.update('voiceAnnounceChats', checked)}
            />
          </SettingsRow>
          <SettingsRow
            label="Show your camera or screen"
            description="During a call you can share your camera or screen so FlexCrew can see what you see. Nothing is shared until you click the camera or screen button in a call."
          >
            <div className="flex flex-wrap gap-2">
              {([
                { key: 'camera', label: 'Camera', icon: Camera },
                { key: 'screen', label: 'Screen', icon: Monitor },
              ] as const).map(({ key, label, icon: Icon }) =>
                vm.permissions?.[key] === 'granted' ? (
                  <span key={key} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-500/10 px-2.5 py-1.5 text-xs text-emerald-300">
                    <Icon className="h-3.5 w-3.5" />{label} allowed
                  </span>
                ) : (
                  <Button key={key} variant="secondary" size="sm" disabled={disabled} onClick={() => void vm.requestPermission(key)}>
                    <Icon className="mr-1.5 h-3.5 w-3.5" />Allow {label.toLowerCase()}
                  </Button>
                )
              )}
            </div>
          </SettingsRow>
          {vm.videoInputs.length > 1 && (
            <SettingsRow label="Camera" htmlFor="setting-voiceCameraDeviceId" stacked>
              <select
                id="setting-voiceCameraDeviceId"
                className={settingsInputClass}
                value={vm.draft.voiceCameraDeviceId}
                onChange={(e) => vm.update('voiceCameraDeviceId', e.target.value)}
              >
                <option value="">Same as my computer’s default</option>
                {vm.videoInputs.map((d) => (
                  <option key={d.deviceId} value={d.deviceId}>{d.label}</option>
                ))}
              </select>
            </SettingsRow>
          )}
        </SettingsCard>

        <SettingsCard
          icon={Volume2}
          title="FlexCrew’s voice"
          description="How FlexCrew sounds when it talks back. Each group only works with that service; if a voice isn’t available, FlexCrew uses the closest one."
        >
          <SettingsRow label="Voice" htmlFor="setting-voicePreset" stacked>
            <div className="flex items-center gap-2">
              <select
                id="setting-voicePreset"
                className={settingsInputClass}
                value={vm.draft.voicePreset}
                onChange={(e) => vm.update('voicePreset', e.target.value)}
              >
                {vm.choices.presetGroups.map((g) => (
                  <optgroup key={g.group} label={g.group}>
                    {g.options.map((o) => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <Button variant="secondary" size="sm" disabled={vm.testingVoice} onClick={() => void vm.testVoicePlayback()}>
                <Volume2 className="mr-1.5 h-3.5 w-3.5" />
                {vm.testingVoice ? 'Playing…' : 'Listen'}
              </Button>
            </div>
          </SettingsRow>
          <SettingsRow
            label="Speaking speed"
            description="How fast FlexCrew talks in voice calls and when reading replies aloud. Press Listen to hear it. Gemini live voice always speaks at its own pace."
            htmlFor="setting-voiceSpeechRate"
            stacked
          >
            <div className="flex items-center gap-3">
              <span className="text-xs text-subtle">Slower</span>
              <input
                id="setting-voiceSpeechRate"
                type="range"
                min={vm.speechRateRange.min}
                max={vm.speechRateRange.max}
                step={vm.speechRateRange.step}
                value={vm.speechRate}
                aria-valuetext={vm.speechRateText}
                onChange={(e) => vm.update('voiceSpeechRate', Number(e.target.value))}
                className="h-1.5 min-w-0 flex-1 cursor-pointer accent-brand"
              />
              <span className="text-xs text-subtle">Faster</span>
              <span className="w-24 shrink-0 text-right text-xs font-medium text-white">{vm.speechRateText}</span>
            </div>
          </SettingsRow>
        </SettingsCard>
      </fieldset>

      <OfflineVoiceModelsCard
        snapshot={vm.offlineModels}
        selectedOfflineStt={vm.draft.voiceOfflineSttModel}
        disabled={locked}
        onSelectOfflineStt={(id) => vm.update('voiceOfflineSttModel', id)}
        onDownload={(id) => void vm.downloadOfflineModel(id)}
        onCancel={(id) => void vm.cancelOfflineDownload(id)}
        onDelete={(id) => void vm.deleteOfflineModel(id)}
        onOpenFolder={vm.openOfflineModelsDir}
        onOpenSourceUrl={vm.openOfflineModelSource}
      />

      <details className="group overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02]">
        <summary className="flex cursor-pointer list-none items-center gap-3 p-5 [&::-webkit-details-marker]:hidden">
          <Settings2 className="h-5 w-5 shrink-0 text-subtle" />
          <span>
            <span className="block text-sm font-semibold text-white">Advanced</span>
            <span className="block text-xs text-muted-foreground">Which services turn speech into text and text into speech. Most people can leave these on Automatic.</span>
          </span>
        </summary>
        <fieldset disabled={locked} className="m-0 min-w-0 divide-y divide-white/[0.06] border-0 border-t border-white/[0.06] p-0">
          <SettingsRow label="Understanding your voice (speech to text)" description={vm.dictationHelp} htmlFor="setting-voiceDictationBackend" stacked>
            <select
              id="setting-voiceDictationBackend"
              className={settingsInputClass}
              value={vm.draft.voiceDictationBackend}
              onChange={(e) => vm.update('voiceDictationBackend', e.target.value as typeof vm.draft.voiceDictationBackend)}
            >
              {vm.choices.dictationBackends.map((o) => (
                <option key={o.value} value={o.value} disabled={!!o.unavailableReason && o.value !== vm.draft.voiceDictationBackend}>
                  {optionLabel(o)}
                </option>
              ))}
            </select>
            {vm.whisperServerChosen && (
              <div className="mt-2">
                <label htmlFor="setting-voiceWhisperServerUrl" className="mb-1 block text-xs font-medium text-white">{WHISPER_SERVER_SETTING.label}</label>
                <input
                  id="setting-voiceWhisperServerUrl"
                  className={settingsInputClass}
                  value={vm.draft.voiceWhisperServerUrl ?? ''}
                  placeholder={WHISPER_SERVER_SETTING.placeholder}
                  spellCheck={false}
                  aria-invalid={!!vm.whisperServerError}
                  onChange={(e) => vm.update('voiceWhisperServerUrl', e.target.value)}
                />
                <p className={`m-0 mt-1 break-words text-[11px] ${vm.whisperServerError ? 'text-amber-300' : 'text-subtle'}`}>{vm.whisperServerError ?? WHISPER_SERVER_SETTING.description}</p>
              </div>
            )}
            {vm.groqChosen && (
              <div className="mt-2">
                <label htmlFor="setting-groqSpeechKey" className="mb-1 block text-xs font-medium text-white">{GROQ_KEY_SETTING.label}</label>
                <input
                  id="setting-groqSpeechKey"
                  type="password"
                  autoComplete="off"
                  spellCheck={false}
                  className={settingsInputClass}
                  value={vm.groqKey.value}
                  placeholder={vm.hasGroqKey && !vm.groqKey.remove ? GROQ_KEY_SETTING.savedPlaceholder : GROQ_KEY_SETTING.placeholder}
                  onChange={(e) => vm.groqKey.setValue(e.target.value)}
                />
                <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1">
                  <p className="m-0 min-w-0 flex-1 break-words text-[11px] text-subtle">{vm.groqKeyStatus}</p>
                  {vm.hasGroqKey && (
                    <label className="flex shrink-0 items-center gap-1.5 text-[11px] text-subtle">
                      <input type="checkbox" checked={vm.groqKey.remove} onChange={(e) => vm.groqKey.setRemove(e.target.checked)} />
                      Remove the saved key
                    </label>
                  )}
                </div>
              </div>
            )}
            {vm.capabilities?.localStt && (
              <p className="m-0 mt-2 text-[11px] text-subtle">
                Offline on this computer: <strong className="text-white">{vm.capabilities.localStt.label}</strong>. {vm.capabilities.localStt.detail}
              </p>
            )}
          </SettingsRow>
          <SettingsRow label="Spoken replies (text to speech)" description={vm.ttsHelp} htmlFor="setting-voiceTtsBackend" stacked>
            <select
              id="setting-voiceTtsBackend"
              className={settingsInputClass}
              value={vm.draft.voiceTtsBackend}
              onChange={(e) => vm.update('voiceTtsBackend', e.target.value as typeof vm.draft.voiceTtsBackend)}
            >
              {vm.choices.ttsBackends.map((o) => (
                <option key={o.value} value={o.value} disabled={!!o.unavailableReason && o.value !== vm.draft.voiceTtsBackend}>
                  {optionLabel(o)}
                </option>
              ))}
            </select>
          </SettingsRow>
          <SettingsRow
            label="Live voice model (optional)"
            description="Leave empty to use the provider’s recommended live model. Only used for live voice calls."
            htmlFor="setting-voiceRealtimeModel"
            stacked
          >
            <input
              id="setting-voiceRealtimeModel"
              list="discovered-realtime-models"
              type="text"
              className={settingsInputClass}
              placeholder="Recommended model"
              value={vm.draft.voiceRealtimeModel}
              onChange={(e) => vm.update('voiceRealtimeModel', e.target.value)}
            />
            <datalist id="discovered-realtime-models">
              {(vm.capabilities?.discoveredRealtimeModels?.[vm.draft.voicePinnedProvider] ?? []).map((id) => (
                <option key={id} value={id} />
              ))}
            </datalist>
          </SettingsRow>
        </fieldset>
      </details>

      <SettingsSaveBar
        changed={vm.changed}
        busy={vm.busy}
        disabled={disabled || vm.saveBlocked}
        saved={vm.saved}
        error={vm.error}
        savedText="Voice settings saved."
        onSave={() => void vm.save()}
      />
    </div>
  );
}

import {
  Camera,
  CheckCircle2,
  Mic,
  Monitor,
  Save,
  Sparkles,
  Upload,
  Volume2,
} from 'lucide-react';
import { Button, cn } from '@lablnet/ui';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { useVoiceSettings } from '../../hooks/useVoiceSettings.js';
import { CREW_ROSTER, VOICE_PRESET_OPTIONS } from '../../lib/voice/crewRoster.js';
import { CrewCharacter } from '../crews/CrewCharacter.js';
import { OfflineVoiceModelsCard } from './OfflineVoiceModelsCard.js';
import { SettingsSwitch } from './ModelList.js';
import { settingsInputClass } from './ProviderSettings.js';

interface VoiceAndCrewSettingsProps {
  snapshot: SettingsSnapshot;
  disabled?: boolean;
  onSaved: (snapshot: SettingsSnapshot) => void;
  onDirty: (dirty: boolean) => void;
}

const PERM_LABEL: Record<string, string> = {
  granted: 'Allowed',
  denied: 'Denied',
  'not-determined': 'Not requested',
  restricted: 'Restricted',
  unknown: 'Unknown',
};

/**
 * Settings → Voice & Crews panel (purely presentational; state/IPC live in useVoiceSettings).
 */
export function VoiceAndCrewSettings({
  snapshot,
  disabled,
  onSaved,
  onDirty,
}: VoiceAndCrewSettingsProps) {
  const vm = useVoiceSettings({ snapshot, onSaved, onDirty });

  return (
    <div className="space-y-6">
      <div className="flex items-start gap-4">
        <div className="rounded-2xl bg-brand/10 p-3 ring-1 ring-brand/20">
          <Mic className="h-6 w-6 text-brand-lighter" />
        </div>
        <div>
          <h2 className="m-0 text-xl font-semibold text-white">Voice, Call Mode &amp; Desktop Crews</h2>
          <p className="mt-2 mb-0 text-sm text-muted-foreground">
            Configure speech-to-text dictation, Interactive Call Mode engines, screen/camera permissions, and your floating Desktop Crew companion.
          </p>
        </div>
      </div>

      {/* Media Permissions Card */}
      <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="m-0 text-sm font-semibold text-white">Device permissions</h3>
          {vm.capabilities && (
            <span className="rounded-full bg-white/[0.06] px-2.5 py-0.5 text-[11px] text-subtle">
              Active call engine: {vm.capabilities.defaultCallResolution.badgeLabel}
            </span>
          )}
        </div>
        <div className="grid gap-2.5 sm:grid-cols-3">
          {([
            { key: 'microphone', label: 'Microphone', icon: Mic },
            { key: 'camera', label: 'Camera', icon: Camera },
            { key: 'screen', label: 'Screen share', icon: Monitor },
          ] as const).map(({ key, label, icon: Icon }) => {
            const status = vm.permissions?.[key] ?? 'unknown';
            const granted = status === 'granted';
            return (
              <div
                key={key}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/[0.08] bg-surface-input px-3 py-2.5"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <Icon className="h-4 w-4 shrink-0 text-subtle" />
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-white">{label}</div>
                    <div className={cn('text-[11px]', granted ? 'text-emerald-300' : 'text-amber-300')}>
                      {PERM_LABEL[status] ?? status}
                    </div>
                  </div>
                </div>
                {granted ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={disabled}
                    onClick={() => void vm.requestPermission(key)}
                  >
                    Allow
                  </Button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Voice & Call Engine Preferences */}
      <fieldset
        disabled={vm.busy || disabled}
        className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02] divide-y divide-white/[0.06]"
      >
        <div className="p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <label htmlFor="setting-voiceCallEngine" className="text-sm font-medium text-white">
                Interactive Call engine
              </label>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                Smart Auto matches OpenAI/Gemini chat models with same-provider Live Voice and keeps Claude, Ollama, and CLI agents on your exact selected model (Cascade) without ever changing ModelPicker.
              </p>
            </div>
          </div>
          <select
            id="setting-voiceCallEngine"
            className={settingsInputClass}
            value={vm.draft.voiceCallEngine}
            onChange={(e) =>
              vm.update('voiceCallEngine', e.target.value as 'auto' | 'cascade' | 'pinned')
            }
          >
            <option value="auto">Smart Auto (Recommended — no silent model switch)</option>
            <option value="cascade">Always use selected chat model (Cascade STT → Agent → TTS)</option>
            <option value="pinned">Pinned Live Voice provider (delegates workspace tools to FlexCrew)</option>
          </select>
        </div>

        {vm.draft.voiceCallEngine === 'pinned' && (
          <div className="grid gap-4 p-5 sm:grid-cols-2">
            <div className="space-y-2">
              <label htmlFor="setting-voicePinnedProvider" className="text-sm font-medium text-white">
                Pinned Live provider
              </label>
              <select
                id="setting-voicePinnedProvider"
                className={settingsInputClass}
                value={vm.draft.voicePinnedProvider}
                onChange={(e) => vm.update('voicePinnedProvider', e.target.value as 'openai' | 'google')}
              >
                <option value="openai">OpenAI Realtime (WebRTC)</option>
                <option value="google">Google Gemini Live (WebSocket)</option>
              </select>
            </div>
            <div className="space-y-2">
              <label htmlFor="setting-voiceRealtimeModel" className="text-sm font-medium text-white">
                Live model override (optional)
              </label>
              <input
                id="setting-voiceRealtimeModel"
                list="discovered-realtime-models"
                type="text"
                className={settingsInputClass}
                placeholder="Automatic provider default"
                value={vm.draft.voiceRealtimeModel}
                onChange={(e) => vm.update('voiceRealtimeModel', e.target.value)}
              />
              <datalist id="discovered-realtime-models">
                {(vm.capabilities?.discoveredRealtimeModels?.[vm.draft.voicePinnedProvider] ?? []).map((id) => (
                  <option key={id} value={id} />
                ))}
              </datalist>
            </div>
          </div>
        )}

        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor="setting-voiceDictationBackend" className="text-sm font-medium text-white">
              Dictation backend (Type while speaking)
            </label>
            <select
              id="setting-voiceDictationBackend"
              className={settingsInputClass}
              value={vm.draft.voiceDictationBackend}
              onChange={(e) =>
                vm.update(
                  'voiceDictationBackend',
                  e.target.value as 'auto' | 'local' | 'openai' | 'gemini' | 'compatible' | 'browser'
                )
              }
            >
              <option value="auto">Automatic (cloud or offline local STT)</option>
              <option value="local">Local Offline STT (macOS Speech / Whisper CLI)</option>
              <option value="openai">OpenAI Transcribe / Whisper</option>
              <option value="gemini">Google Gemini Audio</option>
              <option value="compatible">OpenAI-compatible /audio/transcriptions</option>
              <option value="browser">Browser Speech API fallback</option>
            </select>
            {vm.capabilities?.localStt && (
              <p className="m-0 text-[11px] text-subtle">
                Offline STT: <strong className="text-white">{vm.capabilities.localStt.label}</strong> — {vm.capabilities.localStt.detail}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label htmlFor="setting-voiceDictationLanguage" className="text-sm font-medium text-white">
              Dictation language (optional)
            </label>
            <input
              id="setting-voiceDictationLanguage"
              type="text"
              className={settingsInputClass}
              placeholder="Auto-detect (or e.g. en, es, ur)"
              value={vm.draft.voiceDictationLanguage}
              onChange={(e) => vm.update('voiceDictationLanguage', e.target.value)}
            />
          </div>
        </div>

        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor="setting-voicePushToTalkKey" className="text-sm font-medium text-white">
              Push-to-Talk shortcut (hold to speak)
            </label>
            <input
              id="setting-voicePushToTalkKey"
              type="text"
              className={settingsInputClass}
              placeholder="Alt+Space"
              value={vm.draft.voicePushToTalkKey}
              onChange={(e) => vm.update('voicePushToTalkKey', e.target.value)}
            />
          </div>
          <div className="space-y-2">
            <label htmlFor="setting-voiceInputDeviceId" className="text-sm font-medium text-white">
              Default microphone
            </label>
            <select
              id="setting-voiceInputDeviceId"
              className={settingsInputClass}
              value={vm.draft.voiceInputDeviceId}
              onChange={(e) => vm.update('voiceInputDeviceId', e.target.value)}
            >
              <option value="">System default microphone</option>
              {vm.audioInputs.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {vm.videoInputs.length > 0 && (
          <div className="p-5 space-y-2">
            <label htmlFor="setting-voiceCameraDeviceId" className="text-sm font-medium text-white">
              Default camera
            </label>
            <select
              id="setting-voiceCameraDeviceId"
              className={settingsInputClass}
              value={vm.draft.voiceCameraDeviceId}
              onChange={(e) => vm.update('voiceCameraDeviceId', e.target.value)}
            >
              <option value="">System default camera</option>
              {vm.videoInputs.map((d) => (
                <option key={d.deviceId} value={d.deviceId}>
                  {d.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid gap-4 p-5 sm:grid-cols-2">
          <div className="space-y-2">
            <label htmlFor="setting-voiceTtsBackend" className="text-sm font-medium text-white">
              Cascade voice output (TTS)
            </label>
            <select
              id="setting-voiceTtsBackend"
              className={settingsInputClass}
              value={vm.draft.voiceTtsBackend}
              onChange={(e) =>
                vm.update(
                  'voiceTtsBackend',
                  e.target.value as 'auto' | 'local' | 'openai' | 'compatible' | 'system'
                )
              }
            >
              <option value="auto">Automatic (Kokoro Offline or OpenAI TTS, else System voice)</option>
              <option value="local">Local Offline Neural Voice (Kokoro 82M · Free)</option>
              <option value="openai">OpenAI Speech (gpt-4o-mini-tts / tts-1)</option>
              <option value="compatible">OpenAI-compatible /audio/speech</option>
              <option value="system">System OS voice (Offline)</option>
            </select>
            {vm.capabilities?.localTts && (
              <p className="m-0 text-[11px] text-subtle">
                Offline Voice: <strong className="text-white">{vm.capabilities.localTts.label}</strong>
              </p>
            )}
          </div>

          <div className="space-y-2">
            <label htmlFor="setting-voicePreset" className="text-sm font-medium text-white">
              Voice preset
            </label>
            <div className="flex items-center gap-2">
              <select
                id="setting-voicePreset"
                className={settingsInputClass}
                value={vm.draft.voicePreset}
                onChange={(e) => vm.update('voicePreset', e.target.value)}
              >
                {VOICE_PRESET_OPTIONS.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.label}
                  </option>
                ))}
              </select>
              <Button
                variant="secondary"
                size="sm"
                disabled={vm.testingVoice}
                onClick={() => void vm.testVoicePlayback()}
              >
                <Volume2 className="mr-1.5 h-3.5 w-3.5" />
                {vm.testingVoice ? 'Playing…' : 'Test'}
              </Button>
            </div>
          </div>
        </div>
      </fieldset>

      {/* Transparent On-Demand Offline AI Voice Models Downloader */}
      <OfflineVoiceModelsCard
        snapshot={vm.offlineModels}
        selectedOfflineStt={vm.draft.voiceOfflineSttModel}
        disabled={vm.busy || disabled}
        onSelectOfflineStt={(id) => vm.update('voiceOfflineSttModel', id)}
        onDownload={(id) => void vm.downloadOfflineModel(id)}
        onCancel={(id) => void vm.cancelOfflineDownload(id)}
        onDelete={(id) => void vm.deleteOfflineModel(id)}
        onOpenFolder={vm.openOfflineModelsDir}
        onOpenSourceUrl={vm.openOfflineModelSource}
      />

      {/* Desktop Crews (Pets) Section */}
      <section className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.02] divide-y divide-white/[0.06]">
        <div className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-center gap-3">
            <Sparkles className="h-5 w-5 text-brand-lighter" />
            <div>
              <h3 className="m-0 text-sm font-semibold text-white">Desktop Crews (Floating Companion)</h3>
              <p className="mt-1 mb-0 text-xs text-muted-foreground">
                An animated companion floating above your apps that tracks agent progress, approvals, and quick voice/chat controls.
              </p>
            </div>
          </div>
          <Button variant="secondary" size="sm" disabled={disabled} onClick={() => void vm.toggleCrewNow()}>
            {vm.crewVisible ? 'Hide Crew window' : 'Launch Crew window'}
          </Button>
        </div>

        <div className="flex items-center justify-between gap-5 p-5">
          <div>
            <div className="text-sm font-medium text-white">Launch Desktop Crew on startup</div>
            <p className="mt-1 mb-0 text-xs text-muted-foreground">
              Automatically show your chosen Crew companion when FlexCrew opens.
            </p>
          </div>
          <SettingsSwitch
            checked={!!vm.draft.crewEnabled}
            disabled={vm.busy || disabled}
            label="Launch Desktop Crew on startup"
            onChange={(checked) => vm.update('crewEnabled', checked)}
          />
        </div>

        <div className="flex items-center justify-between gap-5 p-5">
          <div>
            <div className="text-sm font-medium text-white">Keep Crew floating above other windows</div>
            <p className="mt-1 mb-0 text-xs text-muted-foreground">
              Transparent areas remain click-through so you can keep working in other apps uninterrupted.
            </p>
          </div>
          <SettingsSwitch
            checked={!!vm.draft.crewAlwaysOnTop}
            disabled={vm.busy || disabled}
            label="Keep Crew floating above other windows"
            onChange={(checked) => vm.update('crewAlwaysOnTop', checked)}
          />
        </div>

        <div className="flex items-center justify-between gap-5 p-5">
          <div>
            <div className="text-sm font-medium text-white">Match Crew character to active FlexCrew mode</div>
            <p className="mt-1 mb-0 text-xs text-muted-foreground">
              Automatically switches between Bolt (Code), Hoot (Cowork), Sprout (Design/Diagram), and Spark (Chat).
            </p>
          </div>
          <SettingsSwitch
            checked={!!vm.draft.crewFollowAgentMode}
            disabled={vm.busy || disabled}
            label="Match Crew character to active FlexCrew mode"
            onChange={(checked) => vm.update('crewFollowAgentMode', checked)}
          />
        </div>

        <div className="p-5 space-y-2">
          <label htmlFor="setting-crewGlobalShortcut" className="text-sm font-medium text-white">
            Global show/hide Crew hotkey
          </label>
          <input
            id="setting-crewGlobalShortcut"
            type="text"
            className={settingsInputClass}
            placeholder="CommandOrControl+Shift+Space"
            value={vm.draft.crewGlobalShortcut}
            onChange={(e) => vm.update('crewGlobalShortcut', e.target.value)}
          />
        </div>

        <div className="p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <span className="text-sm font-medium text-white">Choose your Crew character</span>
            <Button variant="ghost" size="sm" disabled={vm.busy || disabled} onClick={() => void vm.pickCustomAvatar()}>
              <Upload className="mr-1.5 h-3.5 w-3.5" />
              Upload custom avatar
            </Button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {CREW_ROSTER.map((item) => {
              const selected = vm.draft.crewCharacterId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  disabled={vm.busy || disabled}
                  onClick={() => vm.update('crewCharacterId', item.id)}
                  className={cn(
                    'flex flex-col items-center gap-2 rounded-2xl border p-4 text-center cursor-pointer transition',
                    selected
                      ? 'border-brand bg-brand/10 text-white'
                      : 'border-white/[0.08] bg-surface-input text-subtle hover:border-white/20 hover:text-white'
                  )}
                >
                  <CrewCharacter
                    character={item.id}
                    customAvatarDataUrl={item.id === 'custom' ? vm.customAvatarDataUrl : undefined}
                    mood={selected ? 'speaking' : 'idle'}
                    audioLevel={selected ? 0.35 : 0}
                    size="md"
                  />
                  <div>
                    <div className="text-xs font-semibold text-white">{item.name}</div>
                    <div className="text-[11px] text-brand-lighter">{item.roleTag}</div>
                    <p className="mt-1 mb-0 text-[11px] leading-snug text-subtle">{item.description}</p>
                  </div>
                </button>
              );
            })}
          </div>
          {vm.draft.crewCharacterId === 'custom' && vm.draft.crewCustomAvatarPath && (
            <p className="m-0 text-xs text-subtle truncate">
              Custom image: {vm.draft.crewCustomAvatarPath}
            </p>
          )}
        </div>
      </section>

      <div className="flex items-center justify-end gap-4">
        {vm.changed && (
          <p role="status" className="mr-auto flex items-center gap-2 text-xs text-amber-300">
            <span className="h-1.5 w-1.5 rounded-full bg-amber-300" />
            Unsaved changes
          </p>
        )}
        <Button variant="primary" disabled={vm.busy || disabled || !vm.changed} onClick={() => void vm.save()}>
          <Save className="mr-2 h-4 w-4" />
          {vm.busy ? 'Saving…' : 'Save voice & crew settings'}
        </Button>
      </div>
      {vm.error && <p role="alert" className="text-sm text-rose-300">{vm.error}</p>}
      {vm.saved && <p role="status" className="text-sm text-emerald-300">Voice &amp; Crew settings saved.</p>}
    </div>
  );
}

import { Bell, Eye, MessageCircle, Palette, Sparkles, Upload } from 'lucide-react';
import { Button, cn } from '@lablnet/ui';
import type { SettingsSnapshot } from '@flexcrew/core/services/settings/types.js';
import { useCrewSettings } from '../../hooks/useCrewSettings.js';
import { CREW_ROSTER } from '../../lib/voice/crewRoster.js';
import { CrewCharacter } from '../crew/CrewCharacter.js';
import { SettingsSwitch } from './ModelList.js';
import { ShortcutField } from './ShortcutField.js';
import { HelpNote, SettingsCard, SettingsPageHeader, SettingsRow, SettingsSaveBar } from './SettingsCard.js';

interface CrewSettingsProps {
  snapshot: SettingsSnapshot;
  disabled?: boolean;
  onSaved: (snapshot: SettingsSnapshot) => void;
  onDirty: (dirty: boolean) => void;
}

/**
 * Settings → Desktop Crew: the floating companion, explained in plain language.
 * Purely presentational; state and IPC live in `useCrewSettings`.
 */
export function CrewSettings({ snapshot, disabled, onSaved, onDirty }: CrewSettingsProps) {
  const vm = useCrewSettings({ snapshot, onSaved, onDirty });
  const locked = vm.busy || disabled;

  return (
    <div className="space-y-6">
      <SettingsPageHeader icon={Sparkles} title="Desktop Crew">
        A small animated helper that floats on your screen, even while you work in other apps.
      </SettingsPageHeader>

      <HelpNote>
        <p className="m-0 mb-2 font-medium text-white">What the Crew does</p>
        <ul className="m-0 list-none space-y-2 p-0">
          <li className="flex gap-2">
            <Eye className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-lighter" />
            <span>Shows what FlexCrew is doing: listening, thinking, working or done.</span>
          </li>
          <li className="flex gap-2">
            <Bell className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-lighter" />
            <span>Lets you know when FlexCrew needs your approval, so you don’t have to keep checking the app.</span>
          </li>
          <li className="flex gap-2">
            <MessageCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-brand-lighter" />
            <span>Gives you quick buttons to type a request, talk, or start a voice call without switching windows.</span>
          </li>
        </ul>
        <p className="m-0 mt-2">You can drag it anywhere. Empty space around it doesn’t block clicks to the apps underneath.</p>
      </HelpNote>

      <fieldset disabled={locked} className="m-0 min-w-0 space-y-6 border-0 p-0">
        <SettingsCard
          icon={Sparkles}
          title="Turn on the Crew"
          action={
            <Button variant="secondary" size="sm" disabled={disabled} onClick={() => void vm.toggleCrewNow()}>
              {vm.crewVisible ? 'Hide it now' : 'Show it now'}
            </Button>
          }
        >
          <SettingsRow
            label="Use Desktop Crew"
            description="When on, the Crew appears each time FlexCrew opens and the keyboard shortcut below works. Turning it off closes the Crew."
          >
            <SettingsSwitch
              checked={!!vm.draft.crewEnabled}
              disabled={locked}
              label="Use Desktop Crew"
              onChange={(checked) => vm.update('crewEnabled', checked)}
            />
          </SettingsRow>
          <SettingsRow
            label="Keep it above other windows"
            description="Recommended. If off, the Crew can be covered by other apps."
          >
            <SettingsSwitch
              checked={!!vm.draft.crewAlwaysOnTop}
              disabled={locked}
              label="Keep it above other windows"
              onChange={(checked) => vm.update('crewAlwaysOnTop', checked)}
            />
          </SettingsRow>
          <SettingsRow
            label="Tell me when other chats finish"
            description="The Crew shows a short note when another chat finishes or needs you, and a count of working chats under its name. During a voice call the call voice says it instead."
          >
            <SettingsSwitch
              checked={vm.draft.crewAnnounceChats !== false}
              disabled={locked}
              label="Tell me when other chats finish"
              onChange={(checked) => vm.update('crewAnnounceChats', checked)}
            />
          </SettingsRow>
          <SettingsRow
            label="Show or hide shortcut"
            description="Press these keys anywhere on your computer to show or hide the Crew."
            htmlFor="setting-crewGlobalShortcut"
          >
            <ShortcutField
              id="setting-crewGlobalShortcut"
              value={vm.draft.crewGlobalShortcut}
              onChange={(value) => vm.update('crewGlobalShortcut', value)}
              clearable
              disabled={locked}
            />
          </SettingsRow>
        </SettingsCard>

        <SettingsCard
          icon={Palette}
          title="Choose a character"
          description="Pick the look you like. It reacts to your voice and to what FlexCrew is doing."
          action={
            <Button variant="ghost" size="sm" disabled={locked} onClick={() => void vm.pickCustomAvatar()}>
              <Upload className="mr-1.5 h-3.5 w-3.5" />
              Use my own picture
            </Button>
          }
        >
          <div className="grid gap-3 p-5 sm:grid-cols-2 lg:grid-cols-3">
            {CREW_ROSTER.map((item) => {
              const selected = vm.draft.crewCharacterId === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  aria-pressed={selected}
                  disabled={locked}
                  onClick={() => vm.update('crewCharacterId', item.id)}
                  className={cn(
                    'flex cursor-pointer flex-col items-center gap-2 rounded-2xl border p-4 text-center transition',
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
          <SettingsRow
            label="Change character with the mode"
            description="Bolt for Code, Hoot for Cowork, Sprout for Design and Diagram, Spark for Chat. Turn off to always use the character you picked."
          >
            <SettingsSwitch
              checked={!!vm.draft.crewFollowAgentMode}
              disabled={locked}
              label="Change character with the mode"
              onChange={(checked) => vm.update('crewFollowAgentMode', checked)}
            />
          </SettingsRow>
        </SettingsCard>
      </fieldset>

      <SettingsSaveBar
        changed={vm.changed}
        busy={vm.busy}
        disabled={disabled}
        saved={vm.saved}
        error={vm.error}
        savedText="Desktop Crew settings saved."
        onSave={() => void vm.save()}
      />
    </div>
  );
}

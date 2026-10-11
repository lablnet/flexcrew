import type { ModelChoice } from '@flexcrew/core/services/settings/chatModel.js';
import type { ChatTitlePreferences } from '@flexcrew/core/services/session/automaticChatTitle.js';
import { SettingsSwitch } from './ModelList.js';
import { settingsInputClass } from './ProviderSettings.js';

/** Shared naming controls used by General settings and first-run setup. */
export function ChatNamingFields({ preferences, choices, onEnabled, onModel }: {
  preferences: ChatTitlePreferences;
  choices: ModelChoice[];
  onEnabled: (enabled: boolean) => void;
  onModel: (model: string) => void;
}) {
  return <div className="space-y-4 p-5 text-left">
    <div className="flex items-center justify-between gap-5">
      <div className="min-w-0"><p className="m-0 text-sm font-medium text-white">Automatically name new chats</p><p className="mb-0 mt-1 text-xs leading-relaxed text-muted-foreground">Create a short title from your first message. Custom chat names stay as you set them.</p></div>
      <SettingsSwitch checked={preferences.autoChatTitles} label="Automatically name new chats" onChange={onEnabled} />
    </div>
    {preferences.autoChatTitles && <>
      <label className="block space-y-2 text-sm text-white">Model for chat names
        <select className={settingsInputClass} value={preferences.chatTitleModel} onChange={event => onModel(event.target.value)}>
          <option value="">Automatic · low-cost model for the chat’s provider</option>
          {choices.map(choice => <option key={choice.id} value={choice.id}>{choice.label} · {choice.id}</option>)}
        </select>
      </label>
      <p className="m-0 text-xs leading-relaxed text-muted-foreground">Automatic uses GPT-5.4 nano for OpenAI, Haiku 5.5 for Claude, and Gemini 3.5 Flash-Lite for Google. Local agents, Ollama and custom endpoints use the chat’s configured model. Naming makes one extra short request using only the first message; it is skipped when chat history is off.</p>
    </>}
  </div>;
}

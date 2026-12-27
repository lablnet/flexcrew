import type { BrowserProxyChanges } from './browserProxies.js';
import { DEFAULT_BRANCH_PREFIX, isValidBranchPrefix } from '../worktree/branchNames.js';
import { z } from 'zod';
import { privacyPreferencesSchema } from '../privacy/policy.js';
import { MARKET_PRICE_PROVIDERS } from '../../types/financeMarkets.js';
import { SPEECH_RATE_DEFAULT, SPEECH_RATE_MAX, SPEECH_RATE_MIN } from '../voice/speechRate.js';
import { loopbackUrlProblem } from '../voice/loopbackUrl.js';
import { OFFLINE_WHISPER_MODEL_IDS } from '../voice/offlineModels.js';
import { CONFIRM_COUNTDOWN_SECONDS } from '../flexPilot/safety/countdown.js';
import { vmEnvironmentProfileSchema } from './vmEnvironments.js';
import { vmProviderSchema, vmImageSchema, vmInstanceSchema, vmEnvironmentSchema } from '../../execution/vmConfiguration.js';

const optionalCount = z.number().int().positive().nullable();

/** Electron accelerator modifiers (https://www.electronjs.org/docs/latest/api/accelerator). */
const ACCELERATOR_MODIFIERS = new Set([
  'command', 'cmd', 'control', 'ctrl', 'commandorcontrol', 'cmdorctrl', 'alt', 'option', 'altgr', 'shift', 'super', 'meta',
]);

/** Named Electron accelerator key codes (lowercase); single characters are checked separately. */
const ACCELERATOR_NAMED_KEYS = new Set([
  'plus', 'space', 'tab', 'capslock', 'numlock', 'scrolllock', 'backspace', 'delete', 'insert', 'return', 'enter',
  'up', 'down', 'left', 'right', 'home', 'end', 'pageup', 'pagedown', 'escape', 'esc', 'volumeup', 'volumedown',
  'volumemute', 'medianexttrack', 'mediaprevioustrack', 'mediastop', 'mediaplaypause', 'printscreen',
  'numdec', 'numadd', 'numsub', 'nummult', 'numdiv',
]);

/** Printable single-character key codes Electron accepts (letters, digits and punctuation). */
const ACCELERATOR_CHAR_KEY = /^[A-Za-z0-9)!@#$%^&*(:;+=<,_\->.?/~`{\][|\\}"']$/;

/**
 * Whether `value` is a valid Electron accelerator: zero or more distinct modifiers and
 * exactly one key code, joined by `+` (e.g. `CommandOrControl+Shift+Space`, `F13`).
 * With `requireModifier`, at least one non-Shift modifier must be present so the shortcut
 * can never swallow ordinary typing.
 */
export function isElectronAccelerator(value: string, options: { requireModifier?: boolean } = {}): boolean {
  if (!value || value.length > 64 || /\s/.test(value)) return false;
  const parts = value.split('+');
  const key = parts.pop()!;
  const modifiers = parts.map(part => part.toLowerCase());
  if (modifiers.some(modifier => !ACCELERATOR_MODIFIERS.has(modifier))) return false;
  if (new Set(modifiers).size !== modifiers.length) return false;
  if (options.requireModifier && !modifiers.some(modifier => modifier !== 'shift')) return false;
  const lowerKey = key.toLowerCase();
  return ACCELERATOR_CHAR_KEY.test(key)
    || ACCELERATOR_NAMED_KEYS.has(lowerKey)
    || /^f(?:[1-9]|1[0-9]|2[0-4])$/.test(lowerKey)
    || /^num[0-9]$/.test(lowerKey);
}

/** Accelerator setting; empty disables the shortcut. */
const acceleratorSchema = (fallback: string, requireModifier = false) => z.string().trim().max(64)
  .refine(value => value === '' || isElectronAccelerator(value, { requireModifier }), { message: 'Enter a valid keyboard shortcut such as Alt+Space.' })
  .default(fallback);

/** Realtime voice model id: plain provider model name characters only (or empty for the default). */
const REALTIME_MODEL_PATTERN = /^[A-Za-z0-9._:-]{1,120}$/;

/** BCP-47-style language tag (`en`, `en-US`, `zh-Hant-TW`), `auto`, or empty for auto-detect. */
const LANGUAGE_TAG_PATTERN = /^(?:auto|[A-Za-z]{2,3}(?:-[A-Za-z0-9]{1,8}){0,4})$/;

/**
 * Absolute POSIX, drive-letter or UNC path ending in a raster image extension. SVG is
 * excluded because the host avatar importer (main/crews/crewAvatar.ts) rejects it.
 */
const AVATAR_PATH_PATTERN = /^(?:\/|[A-Za-z]:[\\/]|\\\\)[^\u0000-\u001f]*\.(?:png|jpe?g|gif|webp)$/i;
export const preferencesSchema = z.object({
  ...privacyPreferencesSchema.shape,
  codeIndexEnabled: z.boolean().default(false),
  autoChatTitles: z.boolean().default(true),
  chatTitleModel: z.string().trim().max(200).regex(/^$|^[A-Za-z0-9._-]+:[A-Za-z0-9._:\/-]+$/, 'Choose a provider:model or leave empty for automatic.').default(''),
  defaultMode: z.enum(['chat', 'cowork', 'build']).default('cowork'),
  temperature: z.number().min(0).max(2).default(0.2),
  // How much effort the model puts in (services/llm/effort.ts); null leaves each model at its own default.
  effort: z.enum(['low', 'medium', 'high', 'xhigh', 'max']).nullable().default(null),
  maxTokens: optionalCount.default(null),
  contextWindow: optionalCount.default(null),
  maxTurns: optionalCount.default(null),
  maxBudgetUsd: z.number().positive().nullable().default(null),
  /** Pause a chat before its next step once it has used this much; empty means no limit. */
  chatTokenLimit: optionalCount.default(null),
  chatCostLimitUsd: z.number().positive().nullable().default(null),
  /** The same, for everything used today across all chats. */
  dailyTokenLimit: optionalCount.default(null),
  dailyCostLimitUsd: z.number().positive().nullable().default(null),
  /** First part of the branch a chat's worktree gets, as in `flexcrew/<chat>`. */
  worktreeBranchPrefix: z.string().trim().refine(isValidBranchPrefix, { message: 'Use letters, digits, dots, dashes and underscores, with / between parts (for example flexcrew or feat/ai).' }).default(DEFAULT_BRANCH_PREFIX),
  /** Chats that may work at the same time; further ones wait. Protects memory and tokens. */
  maxRunningSessions: z.number().int().min(1).max(32).default(8),
  /** What kind of Git server a self-hosted host name is (host to kind), asked once from the pull request bar. */
  gitHostKinds: z.record(z.string().regex(/^[a-z0-9]([a-z0-9.-]{0,251}[a-z0-9])?$/), z.enum(['github', 'gitlab', 'bitbucket-cloud', 'bitbucket-server', 'azure-devops', 'gitea'])).refine(value => Object.keys(value).length <= 50, { message: 'Too many saved hosts.' }).default({}),
  autoCompact: z.boolean().default(true),
  toolsOnDemand: z.boolean().default(true),
  autoCompactThreshold: z.number().min(0.1).max(1).default(0.85),
  stream: z.boolean().default(true),
  showTokenUsage: z.boolean().default(true),
  persistHistory: z.boolean().default(true),
  verbose: z.boolean().default(false),
  respectGitignore: z.boolean().default(true),
  permissionMode: z.enum(['ask', 'accept-edits', 'plan', 'auto', 'act']).default('ask'),
  /** Model that checks commands in Auto mode, as `provider:model`; empty uses the chat's own model. */
  safetyCheckModel: z.string().trim().max(200).regex(/^$|^[A-Za-z0-9._-]+:[A-Za-z0-9._:\/-]+$/, 'Use provider:model, for example anthropic:claude-haiku-4-5, or leave empty.').default(''),
  autoApproveEdits: z.boolean().default(false),
  autoApproveShell: z.boolean().default(false),
  supervisorEnabled: z.boolean().default(false),
  appendSystemPrompt: z.string().max(50000).default(''),
  extraDirs: z.array(z.string()).transform(values => values.map(value => value.trim()).filter(Boolean)).default([]),
  connectedDirs: z.array(z.string()).transform(values => values.map(value => value.trim()).filter(Boolean)).default([]),
  allowedTools: z.array(z.string()).transform(values => values.map(value => value.trim()).filter(Boolean)).default([]),
  disallowedTools: z.array(z.string()).transform(values => values.map(value => value.trim()).filter(Boolean)).default([]),
  datahubRunTimeoutMs: z.number().int().min(100).max(3600000).default(180000),
  datahubHandoffTimeoutMs: z.number().int().min(100).max(3600000).default(600000),
  proxyUrl: z.string().default(''),
  proxyUsername: z.string().default(''),
  proxyBypass: z.string().default(''),
  proxyPasswordId: z.string().uuid().optional(),
  vmKvmRunner: z.string().default(''),
  vmVzRunner: z.string().default(''),
  vmReleaseUrl: z.string().default(''),
  desktopControlEnabled: z.boolean().default(false),
  desktopControlFocusMode: z.enum(['auto', 'background', 'foreground']).default('auto'),
  desktopControlAllowAnyApp: z.boolean().default(false),
  desktopControlAdapter: z.enum(['auto', 'unified', 'native']).default('auto'),
  vmProvider: vmProviderSchema.default('native'),
  vmDockerImage: vmImageSchema.default('node:20-alpine'),
  vmLimaInstance: vmInstanceSchema.default('flexcrew'),
  vmEnvironment: vmEnvironmentSchema.default([]),
  vmEnvironments: z.array(vmEnvironmentProfileSchema).max(50).default([]),
  vmActiveEnvironmentId: z.string().nullable().default(null),
  voiceDictationBackend: z.enum(['auto', 'local', 'whisper-server', 'openai', 'groq', 'gemini', 'compatible', 'browser']).default('auto'),
  /** A speech server on this computer (`whisper-server`): a literal loopback address only. */
  voiceWhisperServerUrl: z.string().trim().max(200).refine(value => value === '' || loopbackUrlProblem(value) === null, { message: 'Enter a speech server address on this computer, such as http://127.0.0.1:8080/v1.' }).default(''),
  voiceDictationLanguage: z.string().trim().max(32).refine(value => value === '' || LANGUAGE_TAG_PATTERN.test(value), { message: 'Enter a language tag such as en or en-US.' }).default(''),
  voiceCallEngine: z.enum(['auto', 'cascade', 'pinned']).default('auto'),
  voicePinnedProvider: z.enum(['openai', 'google']).default('openai'),
  voiceRealtimeModel: z.string().trim().refine(value => value === '' || REALTIME_MODEL_PATTERN.test(value), { message: 'Enter a model ID using letters, digits, dot, dash, underscore or colon.' }).default(''),
  voiceTtsBackend: z.enum(['auto', 'local', 'openai', 'compatible', 'system']).default('auto'),
  voiceOfflineSttModel: z.enum(OFFLINE_WHISPER_MODEL_IDS).default('whisper-tiny'),
  voicePreset: z.string().max(64).default('alloy'),
  voicePushToTalkKey: acceleratorSchema('Alt+Space', true),
  voiceInputDeviceId: z.string().max(256).default(''),
  voiceCameraDeviceId: z.string().max(256).default(''),
  /** Speaking speed for FlexCrew's voice (calls and Read aloud), 1 = normal. */
  voiceSpeechRate: z.number().min(SPEECH_RATE_MIN).max(SPEECH_RATE_MAX).default(SPEECH_RATE_DEFAULT),
  /** Voice calls with the chat model: let the user cut in by talking (headphones). Off = mic pauses while FlexCrew speaks. */
  voiceInterruptBySpeaking: z.boolean().default(false),
  /** After a voice call ends, add a short assistant note to the chat (topics, decisions, follow-ups). Very short calls are skipped. */
  voiceCallSummary: z.boolean().default(true),
  /** During a call, say when another chat finishes or needs the user. */
  voiceAnnounceChats: z.boolean().default(true),
  /** The Desktop Crew says when another chat finishes or needs the user (not during a call: the call voice does). */
  crewAnnounceChats: z.boolean().default(true),
  crewEnabled: z.boolean().default(false),
  crewCharacterId: z.enum(['spark', 'bolt', 'hoot', 'sprout', 'custom']).default('spark'),
  crewFollowAgentMode: z.boolean().default(false),
  crewCustomAvatarPath: z.string().trim().max(1024).refine(value => value === '' || AVATAR_PATH_PATTERN.test(value), { message: 'Choose an absolute path to a PNG, JPEG, GIF or WebP image.' }).default(''),
  crewAlwaysOnTop: z.boolean().default(true),
  crewGlobalShortcut: acceleratorSchema('CommandOrControl+Shift+Space'),
  /** After each answer, suggest the next message as ghost text in the composer (one extra small model call). */
  promptSuggestions: z.boolean().default(true),
  /** A message sent while the agent works joins its running turn (Enter); off = it waits for the turn to end. */
  addToRunningTurn: z.boolean().default(true),
  archiveMergedChats: z.boolean().default(false),
  autoDesignCheck: z.boolean().default(false),
  finishCheck: z.boolean().default(true),
  agentMemory: z.boolean().default(true),
  exploreModel: z.string().trim().max(200).regex(/^$|^[A-Za-z0-9._-]+:[A-Za-z0-9._:\/-]+$/, 'Use provider:model, for example anthropic:claude-haiku-4-5, or leave empty.').default(''),
  flexPilotModel: z.string().trim().max(200).regex(/^$|^[A-Za-z0-9._-]+:[A-Za-z0-9._:\/-]+$/, 'Use provider:model, for example openai:gpt-5, or leave empty.').default(''),
  suggestionModel: z.string().trim().max(200).regex(/^$|^[A-Za-z0-9._-]+:[A-Za-z0-9._:\/-]+$/, 'Use provider:model, for example anthropic:claude-haiku-4-5, or leave empty.').default(''),
  /** Global shortcut that captures a screen region into the open chat; empty turns it off. */
  screenshotShortcut: acceleratorSchema('CommandOrControl+Alt+S', true),
  flexPilotShortcut: acceleratorSchema('', true),
  flexPilotMenuBar: z.boolean().default(true),
  flexPilotPace: z.enum(['deliberate', 'balanced', 'fast']).default('balanced'),
  flexPilotMemory: z.boolean().default(true),
  flexPilotRemote: z.boolean().default(false),
  flexPilotCountdown: z.number().int().min(CONFIRM_COUNTDOWN_SECONDS.min).max(CONFIRM_COUNTDOWN_SECONDS.max).default(CONFIRM_COUNTDOWN_SECONDS.default),
  /** Finance live market data. Off until the user opts in, so no symbol or currency leaves the machine before that. */
  marketDataEnabled: z.boolean().default(false),
  /** Where prices come from. 'none' keeps exchange rates (no key needed) without price lookups. */
  marketPriceProvider: z.enum(['none', ...MARKET_PRICE_PROVIDERS]).default('none'),
  /** Credential-store id of the price provider's API key; never sent to the renderer. */
  marketApiKeyId: z.string().uuid().optional(),
  /** The Groq key used only for speech to text, kept in the system keychain. */
  voiceGroqKeyId: z.string().uuid().optional(),
}).superRefine((preferences, context) => {
  const profiles = preferences.vmEnvironments;
  if (new Set(profiles.map(item => item.id)).size !== profiles.length) context.addIssue({ code: 'custom', path: ['vmEnvironments'], message: 'Environment IDs must be unique.' });
  if (new Set(profiles.map(item => item.name.toLowerCase())).size !== profiles.length) context.addIssue({ code: 'custom', path: ['vmEnvironments'], message: 'Choose a different name for each environment.' });
  if (profiles.length && !profiles.some(item => item.id === preferences.vmActiveEnvironmentId)) context.addIssue({ code: 'custom', path: ['vmActiveEnvironmentId'], message: 'Choose an existing active environment.' });
  if (!profiles.length && preferences.vmActiveEnvironmentId !== null) context.addIssue({ code: 'custom', path: ['vmActiveEnvironmentId'], message: 'The active environment does not exist.' });
});
export type DesktopPreferences = z.infer<typeof preferencesSchema>;
/** Preference fields that hold credential ids. They stay in the host and are never sent to the renderer. */
export type PreferenceSecretIds = 'proxyPasswordId' | 'marketApiKeyId' | 'voiceGroqKeyId';
export type PreferencesInput = Omit<DesktopPreferences, PreferenceSecretIds> & {
  browserProxies?: BrowserProxyChanges;
  proxyPassword?: string;
  removeProxyPassword?: boolean;
  /** A new market price provider API key; omit to keep the saved one. */
  marketApiKey?: string;
  removeMarketApiKey?: boolean;
  /** A new Groq key for speech to text; omit to keep the saved one. */
  groqSpeechKey?: string;
  removeGroqSpeechKey?: boolean;
  revision: number;
};

export const preferenceGroups = [
  { id: 'general', title: 'General', description: 'Make FlexCrew work the way you do.', fields: [
    { key: 'defaultMode', label: 'Start in', description: 'Choose the opening mode for the next app launch.', kind: 'select', choices: ['chat','cowork','build'] },
    { key: 'screenshotShortcut', label: 'Screenshot shortcut', description: 'Press these keys anywhere on your computer to select part of the screen and attach it to the open chat. Clear it to turn the shortcut off.', kind: 'shortcut' },
    { key: 'agentMemory', label: 'Let the agent remember between chats', description: 'In Code and Cowork chats the agent can save small notes about how you like to work and about the project (a correction you made, a preference, where something lives) and sees their titles in later chats of the same project. Notes are kept on this computer, outside the project folder; passwords and keys are never saved. See and delete them with "Agent memory" in the command palette.', kind: 'switch' },
    { key: 'addToRunningTurn', label: 'Messages sent while the agent works join its task', description: 'Press Enter while the agent is working and your message is read at its next step, without stopping it: it answers your question or changes course and carries on. Alt+Enter keeps a message waiting until the agent is done instead. Turn this off to make Enter wait and Alt+Enter join.', kind: 'switch' },
    { key: 'finishCheck', label: 'Check the work before finishing', description: 'In a Code chat, when the agent stops with items left on its task list, or after changing files without running anything to check them, FlexCrew asks it once to finish and verify. This can add one extra turn after a message.', kind: 'switch' },
    { key: 'autoDesignCheck', label: 'Check my build against the design after changes', description: 'In a project with a design handoff and a running preview, after a turn that changed files FlexCrew asks the assistant to compare every remembered screen with the design and fix real differences (at most twice in a row). Each check is a normal turn, so it uses your model and counts toward your limits.', kind: 'switch' },
    { key: 'archiveMergedChats', label: 'Archive a chat when its pull request is merged', description: 'When the pull request of the open Code chat is merged, the chat is archived (never deleted; its worktree is kept until you remove it). FlexCrew looks once a minute while that chat is open.', kind: 'switch' },
    { key: 'promptSuggestions', label: 'Suggest my next message', description: 'After each answer, FlexCrew suggests what you might ask next as grey text in the message box. Press Tab to use it. This asks your model one extra short question per answer.', kind: 'switch' },
    { key: 'suggestionModel', label: 'Model for suggestions', description: 'Leave empty to use the chat\'s own model, or name a smaller, cheaper one as provider:model. The last few messages of the chat are sent to that model.', kind: 'text' },
    { key: 'exploreModel', label: 'Model for search specialists', description: 'Specialists that only find and read (explore, research) can use a smaller, faster model while the chat keeps its own. Name one of your enabled models as provider:model, or leave empty to use the chat\'s model.', kind: 'text' },
    { key: 'stream', label: 'Stream responses', description: 'Show answers as they are generated.', kind: 'switch' },
    { key: 'showTokenUsage', label: 'Show token usage', description: 'Display conversation context usage.', kind: 'switch' },
    { key: 'persistHistory', label: 'Save conversation history', description: 'Turning off stops saving immediately. Turning on applies to new chats, so private messages are not saved retroactively. Previously saved chats remain.', kind: 'switch' },
    { key: 'verbose', label: 'Detailed diagnostics', description: 'Write model timings and outcomes to this project’s runtime-diagnostics.jsonl. Message text and API keys are excluded.', kind: 'switch' },
  ] },
  { id: 'flexPilot', title: 'Flex Pilot', description: 'Flex Pilot does tasks on this computer from a small bar: open it from the menu bar, its shortcut or the command palette.', fields: [
    { key: 'flexPilotShortcut', label: 'Flex Pilot shortcut', description: 'Press these keys in any app to open the Flex Pilot bar aimed at that app and start listening for the task. Off until you choose keys.', kind: 'shortcut' },
    { key: 'flexPilotMenuBar', label: 'Show Flex Pilot in the menu bar', description: 'An icon in the menu bar (the system tray on Windows and Linux) opens the Flex Pilot bar.', kind: 'switch' },
    { key: 'flexPilotPace', label: 'How fast Flex Pilot acts', description: 'The pause after each click or keystroke. Slower is easier to follow; the safety checks are the same at every speed.', kind: 'select', choices: ['deliberate', 'balanced', 'fast'], choiceLabels: { deliberate: 'Slow', balanced: 'Normal', fast: 'Fast' } },
    { key: 'flexPilotCountdown', label: 'Seconds to review a risky step', description: 'Before Flex Pilot sends, deletes, pays or does anything else that is hard to undo, it shows the step and waits this long for you to say yes. If you do nothing, the step is cancelled. Pointing at the question pauses the countdown.', kind: 'number', min: CONFIRM_COUNTDOWN_SECONDS.min, max: CONFIRM_COUNTDOWN_SECONDS.max, step: 1 },
    { key: 'flexPilotMemory', label: 'Remember my recent tasks', description: 'Flex Pilot keeps a short list of the tasks you gave it and the preferences you stated in them ("remember that I use Arc", "I prefer dark mode") on this computer, and sends that list to its model with each task. Passwords and keys are never kept. See and clear it below.', kind: 'switch' },
    { key: 'flexPilotRemote', label: 'Let other programs use Flex Pilot', description: 'Lets the flexcrew command line (flexcrew pilot "…") and AI agents on this computer, such as Claude Code through flexcrew pilot mcp, give Flex Pilot tasks while FlexCrew is open. They can never take over your pointer, and only you answer its questions about risky steps, here in the bar. Only programs running as you on this computer can connect.', kind: 'switch' },
    { key: 'flexPilotModel', label: 'Model for Flex Pilot', description: 'Flex Pilot uses your default model to look at your screen and plan, whichever chat is open. Name another of your enabled models as provider:model (it must be able to see images), or leave empty. Screenshots of the app Flex Pilot works in are sent to that model, and its use counts toward today\'s limits.', kind: 'text' },
  ] },
  { id: 'agent', title: 'Agent & generation', description: 'Control response generation, context, and task limits.', fields: [
    { key: 'temperature', label: 'Temperature', description: 'Lower values produce more consistent responses.', kind: 'number', min: 0, max: 2, step: 0.1 },
    { key: 'effort', label: 'Effort', description: 'How much the model thinks before answering. Higher levels cost more tokens. Used by models that support it (Claude 4.5 and newer, OpenAI reasoning models, Claude Code); also in the composer next to the model.', kind: 'select', choices: ['automatic','low','medium','high','xhigh','max'] },
    { key: 'maxTokens', label: 'Maximum output tokens', kind: 'number', min: 1 },
    { key: 'contextWindow', label: 'Context window override', description: 'Leave empty to use model defaults.', kind: 'number', min: 1 },
    { key: 'maxTurns', label: 'Maximum task turns', kind: 'number', min: 1 },
    { key: 'maxBudgetUsd', label: 'Task budget (USD)', kind: 'number', min: 0.01, step: 0.01 },
    { key: 'chatTokenLimit', label: 'Pause a chat after (tokens)', description: 'When a chat has used this many tokens it pauses before its next step and asks whether to continue. Leave empty for no limit.', kind: 'number', min: 1 },
    { key: 'chatCostLimitUsd', label: 'Pause a chat after (estimated USD)', description: 'The same, by estimated cost. Costs are estimates, not your provider\'s bill.', kind: 'number', min: 0.01, step: 0.01 },
    { key: 'dailyTokenLimit', label: 'Daily limit (tokens)', description: 'Counts everything FlexCrew uses today, across all chats. Chats pause when it is reached.', kind: 'number', min: 1 },
    { key: 'dailyCostLimitUsd', label: 'Daily limit (estimated USD)', kind: 'number', min: 0.01, step: 0.01 },
    { key: 'maxRunningSessions', label: 'Maximum running chats', description: 'How many chats may work at the same time. Others wait their turn.', kind: 'number', min: 1, max: 32 },
    { key: 'autoCompact', label: 'Automatically compact context', kind: 'switch' },
    { key: 'toolsOnDemand', label: 'Load connector tools when needed', description: 'With many connector or plugin tools, FlexCrew tells the model only their names and loads a tool\'s details when the model asks for it. This leaves more room for the conversation. Turn it off if your model has trouble finding its tools.', kind: 'switch' },
    { key: 'autoCompactThreshold', label: 'Compact at context fraction', kind: 'number', min: 0.1, max: 1, step: 0.05 },
    { key: 'supervisorEnabled', label: 'Task supervisor', description: 'Run the existing task router before agent execution.', kind: 'switch' },
    { key: 'appendSystemPrompt', label: 'Additional instructions', kind: 'textarea' },
  ] },
  { id: 'permissions', title: 'Permissions & workspace', description: 'Choose approval defaults and workspace access.', fields: [
    { key: 'worktreeBranchPrefix', label: 'Worktree branch prefix', description: 'A Code chat that uses its own worktree works on a branch named <prefix>/<chat>.', kind: 'text' },
    { key: 'permissionMode', label: 'Default approval mode', kind: 'select', choices: ['ask','accept-edits','plan','auto','act'] },
    { key: 'safetyCheckModel', label: 'Safety check model (Auto mode)', description: 'In Auto mode a model decides whether each command may run without asking. Leave empty to use the chat\'s own model, or name another as provider:model. Each command, the folder and your last request are sent to that model.', kind: 'text' },
    { key: 'autoApproveEdits', label: 'Automatically approve file edits', kind: 'switch' },
    { key: 'autoApproveShell', label: 'Automatically approve shell commands', kind: 'switch' },
    { key: 'respectGitignore', label: 'Respect .gitignore', description: 'Keep ignored files out of workspace tools.', kind: 'switch' },
    { key: 'extraDirs', label: 'Additional allowed directories', description: 'One absolute directory per line.', kind: 'lines' },
    { key: 'connectedDirs', label: 'Default connected folders', description: 'Used when opening a workspace without its own folder selection.', kind: 'lines' },
    { key: 'allowedTools', label: 'Allowed tools', description: 'One tool name per line. Empty uses the mode defaults.', kind: 'lines' },
    { key: 'disallowedTools', label: 'Blocked tools', kind: 'lines' },
  ] },
  { id: 'network', title: 'Browser & network', description: 'Browser deadlines and DataHub proxy settings.', fields: [
    { key: 'datahubRunTimeoutMs', label: 'Browser run timeout (milliseconds)', kind: 'number', min: 100, max: 3600000 },
    { key: 'datahubHandoffTimeoutMs', label: 'Sign-in handoff timeout (milliseconds)', kind: 'number', min: 100, max: 3600000 },
  ] },
  { id: 'desktopControl', title: 'Desktop Computer Use', description: 'Allow Code and Cowork agents to inspect and control desktop apps.', fields: [
    { key: 'desktopControlEnabled', label: 'Enable Desktop Computer Use', description: 'Exposes desktop_observe, desktop_accessibility, and desktop_act in Code and Cowork modes.', kind: 'switch' },
    { key: 'desktopControlFocusMode', label: 'Window focus strategy', description: 'Auto tries zero-cursor Accessibility/background events first and focuses foreground for GPU/custom canvases.', kind: 'select', choices: ['auto', 'background', 'foreground'] },
    { key: 'desktopControlAllowAnyApp', label: 'Allow any non-blocked app without prompting', description: 'Skips first-use per-app prompts while keeping credential and security apps blocked.', kind: 'switch' },
    { key: 'desktopControlAdapter', label: 'Model tool adapter', description: 'Controls how your selected model interacts with desktop apps. Auto and Unified work with any model; Native uses built-in computer-use formatting on supported Claude and OpenAI models without switching your model.', kind: 'select', choices: ['auto', 'unified', 'native'] },
  ] },
] satisfies Array<{ id: string; title: string; description: string; fields: Array<{ key: keyof DesktopPreferences; label: string; description?: string; kind: 'switch'|'select'|'number'|'text'|'textarea'|'lines'|'shortcut'; choices?: string[]; choiceLabels?: Record<string, string>; min?: number; max?: number; step?: number }> }>;

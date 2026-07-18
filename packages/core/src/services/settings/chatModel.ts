/**
 * A model chosen for one chat. The app-wide default (Settings) still decides the model of every
 * chat that has none of its own; a chat's own model is used only while Settings still offers it.
 */
import * as fs from 'node:fs';
import * as path from 'node:path';
import type { AgentConfig } from '../../types/core.js';
import { resolveModelContext } from '../../config/modelContext.js';
import { isLocalAgent, type AppSettings, type ProviderSettings } from './types.js';

const MODEL_ID = /^[a-z][a-z0-9_-]{0,40}:[^\s:][^\s]{0,200}$/;

export function isChatModelId(value: unknown): value is string {
  return typeof value === 'string' && MODEL_ID.test(value);
}

export interface ModelChoice {
  /** `provider:model`. */
  id: string;
  label: string;
}

/** Every model the user enabled in Settings, across providers. Local CLI agents are left out: they are not models FlexCrew calls. */
export function enabledModelChoices(settings: { providers: ReadonlyArray<Pick<ProviderSettings, 'id' | 'model' | 'enabledModels' | 'modelNames'>> }): ModelChoice[] {
  const choices: ModelChoice[] = [];
  for (const provider of settings.providers) {
    if (isLocalAgent(provider.id)) continue;
    const models = provider.enabledModels?.length ? provider.enabledModels : provider.enabledModels ? [] : [provider.model];
    for (const model of models) {
      if (!model) continue;
      const id = `${provider.id}:${model}`;
      if (isChatModelId(id) && !choices.some(choice => choice.id === id)) choices.push({ id, label: provider.modelNames?.[model] ?? model });
    }
  }
  return choices;
}

/**
 * The configuration of a chat that has its own model. Returns `config` unchanged when the chat
 * has none, or when Settings no longer offers that model (the chat then follows the default).
 */
export function withChatModel(config: AgentConfig, settings: AppSettings, chatModel: string | undefined): AgentConfig {
  if (!chatModel || chatModel === config.model || !enabledModelChoices(settings).some(choice => choice.id === chatModel)) return config;
  const separator = chatModel.indexOf(':');
  const provider = settings.providers.find(item => item.id === chatModel.slice(0, separator));
  return {
    ...config,
    model: chatModel,
    ...resolveModelContext(chatModel, provider?.modelContextWindows?.[chatModel.slice(separator + 1)], settings.preferences.contextWindow),
    // The supervisor is off only for local CLI agents, which are never a chat's own model.
    supervisorEnabled: settings.preferences.supervisorEnabled,
  };
}

/** Which chats have their own model. One small file; a damaged file reads as empty. */
export class ChatModelStore {
  constructor(private readonly file: string) {}

  get(sessionName: string): string | undefined {
    const value = this.read()[sessionName];
    return isChatModelId(value) ? value : undefined;
  }

  set(sessionName: string, model: string): void {
    if (!isChatModelId(model)) throw new Error('That is not a model id.');
    const data = this.read();
    data[sessionName] = model;
    this.write(data);
  }

  remove(sessionName: string): void {
    const data = this.read();
    if (!(sessionName in data)) return;
    delete data[sessionName];
    this.write(data);
  }

  private read(): Record<string, string> {
    const data: Record<string, string> = Object.create(null);
    try {
      const raw: unknown = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const [name, model] of Object.entries(raw)) if (isChatModelId(model)) data[name] = model;
      }
    } catch {
      // Missing or damaged: no chat has its own model.
    }
    return data;
  }

  private write(data: Record<string, string>): void {
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const temporary = `${this.file}.${process.pid}.tmp`;
    fs.writeFileSync(temporary, JSON.stringify(data));
    fs.renameSync(temporary, this.file);
  }
}

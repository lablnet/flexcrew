/**
 * Plain-language explanations for errors a model provider returns.
 *
 * A failed turn used to show the provider's raw reply, for example
 * `400 {"type":"error","error":{"type":"invalid_request_error",...}}`. This module turns the
 * common, fixable failures (a refused key, a key that needs a workspace, no credits, an unknown
 * model, rate limits, overload) into one sentence that says what to do. It reads only the status,
 * the error type and a few known markers; the provider's own text is never shown or logged here.
 *
 * Pure and Node-free: the renderer imports `errorOpensModelSettings` to decide whether an error
 * card offers an "Open settings" button.
 */

/** Where provider keys are managed. Every advice that sends the user to Settings names it. */
export const MODEL_SETTINGS_PATH = 'Settings → Models & providers';

export type ProviderErrorKind =
  | 'auth'
  | 'workspace'
  | 'workspace-invalid'
  | 'permission'
  | 'model-missing'
  | 'credits'
  | 'rate-limit'
  | 'overloaded'
  | 'credentials-locked';

export interface ProviderErrorAdvice {
  kind: ProviderErrorKind;
  /** One or two plain sentences for the user. */
  message: string;
}

const PROVIDER_NAMES: Record<string, string> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  google: 'Google Gemini',
  google_genai: 'Google Gemini',
  compatible: 'Your OpenAI-compatible server',
  ollama: 'Ollama',
};

interface ErrorFacts {
  status?: number;
  /** Error type from the body, e.g. `authentication_error`, `invalid_api_key`, `RESOURCE_EXHAUSTED`. */
  type?: string;
  /** All text the error carries, lower-cased, used only to look for known markers. */
  text: string;
}

function record(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object' ? value as Record<string, unknown> : undefined;
}

/** The JSON body embedded in a message such as `400 {"type":"error",...} Troubleshooting URL: ...`. */
function embeddedBody(message: string): Record<string, unknown> | undefined {
  const start = message.indexOf('{');
  const end = message.lastIndexOf('}');
  if (start < 0 || end <= start) return undefined;
  try {
    return record(JSON.parse(message.slice(start, end + 1)));
  } catch {
    return undefined;
  }
}

/** Reads status and type from the SDK error object, or from the text LangChain wraps it in. */
function factsOf(error: unknown): ErrorFacts {
  const object = record(error);
  const message = error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  const statusField = object?.status ?? object?.statusCode;
  const leading = /^\s*(\d{3})\b/.exec(message);
  const status = typeof statusField === 'number' ? statusField : leading ? Number(leading[1]) : undefined;

  const body = record(object?.error) ?? embeddedBody(message);
  const inner = record(body?.error) ?? body;
  const type = [inner?.type, inner?.code, inner?.status, object?.code]
    .find((value): value is string => typeof value === 'string' && value.length > 0);

  const details = Array.isArray(inner?.details) ? JSON.stringify(inner.details) : '';
  const text = `${message} ${typeof inner?.message === 'string' ? inner.message : ''} ${details}`.toLowerCase();
  return { status, type: type?.toLowerCase(), text };
}

function providerOf(model: string | undefined): { id: string; name: string; model?: string } {
  const separator = model?.indexOf(':') ?? -1;
  const id = model && separator > 0 ? model.slice(0, separator) : '';
  return { id, name: PROVIDER_NAMES[id] ?? 'The model provider', model: separator > 0 ? model!.slice(separator + 1) : model };
}

/** The kind of failure, or undefined when it is not one of the known, fixable ones. */
function kindOf({ status, type, text }: ErrorFacts): ProviderErrorKind | undefined {
  if (text.includes('saved credentials could not be unlocked')) return 'credentials-locked';
  // Checked before 'workspace': this one names the same header but means the ID itself is wrong.
  if (text.includes('must be a valid workspace id')) return 'workspace-invalid';
  if (text.includes('anthropic-workspace-id') || text.includes('not scoped to a workspace')) return 'workspace';
  if (text.includes('credit balance is too low') || type === 'insufficient_quota') return 'credits';
  if (status === 401 || type === 'authentication_error' || type === 'invalid_api_key'
    || text.includes('api_key_invalid') || text.includes('invalid x-api-key') || text.includes('incorrect api key')) return 'auth';
  if (status === 529 || type === 'overloaded_error') return 'overloaded';
  if (status === 429 || type === 'rate_limit_error' || type === 'resource_exhausted') return 'rate-limit';
  if (status === 403 || type === 'permission_error' || type === 'permission_denied') return 'permission';
  if (status === 404 && (type === 'not_found_error' || type === 'model_not_found' || text.includes('model'))) return 'model-missing';
  return undefined;
}

/**
 * Explains a failed model request in plain words, or returns undefined when the error is not a
 * known provider failure (the caller then shows its own message).
 *
 * @param error What the model call threw
 * @param model The chat's `provider:model` id, used to name the provider and the model
 */
export function describeProviderError(error: unknown, model?: string): ProviderErrorAdvice | undefined {
  const kind = kindOf(factsOf(error));
  if (!kind) return undefined;
  const provider = providerOf(model);
  const name = provider.name;
  switch (kind) {
    case 'credentials-locked':
      return { kind, message: `FlexCrew can't unlock the keys saved on this computer, so it can't use your API key. Open ${MODEL_SETTINGS_PATH} and choose Start fresh, then enter the key again.` };
    case 'workspace':
      return { kind, message: `This Anthropic key was made for the whole organization, so each request has to name a workspace. Enter your workspace ID in ${MODEL_SETTINGS_PATH} → Anthropic, or use a key made inside a workspace.` };
    case 'workspace-invalid':
      return { kind, message: `Anthropic doesn't recognise the workspace ID. Copy the workspace ID from the Anthropic Console, or clear the field if your key was made inside a workspace.` };
    case 'auth':
      return { kind, message: `${name} refused the API key. Check it or paste a new one in ${MODEL_SETTINGS_PATH}.` };
    case 'credits':
      return { kind, message: `${name} says this account has no credits left for this key. Add credits on the provider's billing page, then try again.` };
    case 'permission':
      return { kind, message: `${name} says this key isn't allowed to do that. Check the key's permissions in the provider's console, or use another key in ${MODEL_SETTINGS_PATH}.` };
    case 'model-missing':
      return { kind, message: `${name} doesn't offer ${provider.model ? `the model "${provider.model}"` : 'this model'} to this key. Pick another model, or refresh the model list in ${MODEL_SETTINGS_PATH}.` };
    case 'rate-limit':
      return { kind, message: `${name} is limiting requests right now. Wait a moment, then try again.` };
    case 'overloaded':
      return { kind, message: `${name} is overloaded right now. Try again in a moment.` };
  }
}

/** The message to show for a failed turn: the plain explanation when there is one, else the error's own text. */
export function turnErrorMessage(error: unknown, model?: string): string {
  return describeProviderError(error, model)?.message
    ?? (error instanceof Error ? error.message : String(error));
}

/** Whether an error message sends the user to the model settings, so its card can offer a button. */
export function errorOpensModelSettings(message: string): boolean {
  return message.includes(MODEL_SETTINGS_PATH);
}

import type { ModelDiscovery, ModelOption, ProviderId } from '@flexcrew/core/services/settings/types.js';
import { providerCatalog } from '@flexcrew/core/services/settings/types.js';
import { describeProviderError } from '@flexcrew/core/services/llm/providerErrors.js';
import * as http from 'node:http';
import * as https from 'node:https';

export function validateEndpoint(id: ProviderId, value: string): string {
  const url = new URL(value);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password || url.search || url.hash ||
      (url.protocol !== 'https:' && !(url.protocol === 'http:' && local))) {
    throw new Error('Use HTTPS, or HTTP for a local server. Do not put credentials in the URL.');
  }
  if (id !== 'compatible' && id !== 'ollama' &&
      url.href.replace(/\/$/, '') !== providerCatalog.find(p => p.id === id)?.endpoint) {
    throw new Error('Use the provider’s official endpoint, or choose OpenAI-compatible for a custom server.');
  }
  return url.href.replace(/\/$/, '');
}

/**
 * The provider answered and refused the key, the workspace or the account's access. Saving checks
 * for this one error type, so a key that is wrong is not kept, while a network failure (offline,
 * a firewall) never stops a save.
 */
export class KeyRefusedError extends Error {}

/** The kinds of provider answer that mean these credentials will not work as entered. */
const REFUSALS = new Set(['auth', 'workspace', 'workspace-invalid', 'permission']);

/** What Anthropic accepts as a workspace ID header value; anything else is refused before a request. */
const WORKSPACE_ID = /^[A-Za-z0-9_-]{1,128}$/;

interface ModelPage {
  data?: Array<{ id: string; display_name?: string; context_length?: number; max_input_tokens?: number }>;
  models?: Array<{ name: string; displayName?: string; supportedGenerationMethods?: string[]; inputTokenLimit?: number }>;
  has_more?: boolean; last_id?: string; nextPageToken?: string;
}

/** Map structured API diagnostics to safe guidance; never echo response messages or credentials. */
export async function modelDiscoveryError(response: Response, id: ProviderId): Promise<Error> {
  let reason = '';
  let advice: ReturnType<typeof describeProviderError>;
  try {
    const body = await response.json() as { error?: { status?: string; details?: Array<{ reason?: string }> } };
    // The shared explanation (core `providerErrors.ts`) reads only the status, the error type and known markers.
    advice = id === 'google' ? undefined : describeProviderError({ status: response.status, error: body }, `${id}:`);
    const explanations: Record<string, string> = {
      API_KEY_INVALID: 'The API key is invalid. Replace it with a Gemini Developer API key from Google AI Studio.',
      API_KEY_EXPIRED: 'The API key has expired. Create a replacement key in Google AI Studio.',
      API_KEY_SERVICE_BLOCKED: 'This key’s API restrictions block the Generative Language API. Update its allowed APIs in Google Cloud.',
      API_KEY_HTTP_REFERRER_BLOCKED: 'This key only permits specific websites. Use a key whose restrictions allow a desktop application.',
      API_KEY_IP_ADDRESS_BLOCKED: 'This key does not allow this computer’s public IP address. Check its IP restrictions.',
      SERVICE_DISABLED: 'Enable the Generative Language API in the Google Cloud project that owns this key.',
      BILLING_DISABLED: 'Google requires billing to be enabled for this project.',
      CONSUMER_INVALID: 'Google rejected the project associated with this API key. Check the project in Google AI Studio.',
    };
    for (const detail of body.error?.details ?? []) {
      if (detail.reason && explanations[detail.reason]) { reason = `${explanations[detail.reason]} (${detail.reason})`; break; }
    }
    if (!reason && body.error?.status === 'FAILED_PRECONDITION') reason = 'Google reports that a project prerequisite is not met. Check API availability for your region and whether this project requires billing. (FAILED_PRECONDITION)';
  } catch { /* Malformed error responses still get a bounded, redacted fallback. */ }
  if (advice && REFUSALS.has(advice.kind)) return new KeyRefusedError(advice.message);
  // A Gemini key Google calls invalid, expired or blocked, or a 401/403, is a refusal like Anthropic's.
  const googleRefused = response.status === 401 || response.status === 403 || reason.includes('(API_KEY_');
  if (id === 'google') return new (googleRefused ? KeyRefusedError : Error)(`Gemini model discovery failed (HTTP ${response.status}). ${reason || (response.status === 400
    ? 'Google rejected the request. Check that you entered a Gemini Developer API key from Google AI Studio, without quotes or a Bearer prefix, and that its restrictions permit this app.'
    : response.status === 429 ? 'The project’s request quota is exhausted. Check Google AI Studio usage and retry later.'
    : 'Check the key’s project, API access and application restrictions in Google AI Studio.')}`);
  if (response.status === 401 || response.status === 403) return new KeyRefusedError('The provider rejected these credentials or account permissions.');
  return new Error(`Model discovery failed (HTTP ${response.status}). Check provider configuration and account access.`);
}

/** Direct host HTTP bypasses proxy settings and bounds the entire response time. A `payload` makes it a JSON POST. */
function readOllamaJson(endpoint: string, path: string, timeoutMs: number, payload?: unknown): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const url = new URL(`${validateEndpoint('ollama', endpoint).replace(/\/(?:api(?:\/tags)?|v1)$/, '')}${path}`);
    const data = payload === undefined ? undefined : JSON.stringify(payload);
    const options = data === undefined ? { agent: false as const }
      : { agent: false as const, method: 'POST', headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } };
    const request = (url.protocol === 'https:' ? https : http).request(url, options, response => {
      if (response.statusCode !== 200) { response.resume(); reject(new Error(`Ollama returned HTTP ${response.statusCode}.`)); return; }
      let body = '';
      response.setEncoding('utf8');
      response.on('data', chunk => { body += chunk; if (body.length > 16 * 1024 * 1024) request.destroy(new Error('Ollama model list is too large.')); });
      response.on('error', reject);
      response.on('end', () => {
        try {
          resolve(JSON.parse(body));
        } catch { reject(new Error('The endpoint responded, but it is not an Ollama model API.')); }
      });
    });
    const timer = setTimeout(() => request.destroy(new Error('Ollama connection timed out.')), timeoutMs);
    request.once('close', () => clearTimeout(timer));
    request.on('error', error => reject(new Error(
      error.message.includes('timed out')
        ? 'Ollama connection timed out.'
        : error.message.includes('too large')
          ? error.message
          : 'Ollama server is not reachable at this address.',
    )));
    request.end(data);
  });
}

/**
 * Window FlexCrew asks Ollama to allocate when the model allows more. Ollama's own default (4,096)
 * is smaller than the agent's system prompt and tools, so it must never become the model's limit.
 */
export const OLLAMA_REQUESTED_CONTEXT = 32_768;

/** At most this many `/api/show` lookups per discovery, so a huge local library stays quick. */
const MAX_OLLAMA_SHOW_LOOKUPS = 64;
const OLLAMA_SHOW_CONCURRENCY = 6;

/** The model's own maximum from `/api/show` (`model_info["<arch>.context_length"]`), if reported. */
async function readOllamaMaxContext(endpoint: string, name: string, timeoutMs: number): Promise<number | undefined> {
  try {
    const shown = await readOllamaJson(endpoint, '/api/show', timeoutMs, { model: name }) as { model_info?: Record<string, unknown> };
    const info = shown?.model_info;
    if (!info || typeof info !== 'object') return undefined;
    const arch = typeof info['general.architecture'] === 'string' ? info['general.architecture'] : undefined;
    const preferredKey = arch ? `${arch}.context_length` : undefined;
    if (preferredKey && preferredKey in info) {
      const preferred = validContextWindow(info[preferredKey]);
      if (preferred) return preferred;
    }
    const key = Object.keys(info).find(item => item.endsWith('.context_length'));
    return key ? validContextWindow(info[key]) : undefined;
  } catch { return undefined; }
}

/**
 * The window FlexCrew budgets for and sends as `num_ctx`: a larger allocation the user already chose
 * (from `/api/ps`, e.g. `OLLAMA_CONTEXT_LENGTH`) wins, otherwise `OLLAMA_REQUESTED_CONTEXT`, never above
 * the model's maximum. A running window alone is not trusted as the limit, because it is usually just
 * Ollama's default and would otherwise be sent back as `num_ctx` forever.
 */
export function ollamaContextWindow(maximum: number | undefined, running: number | undefined): number | undefined {
  if (!maximum) return running && running > OLLAMA_REQUESTED_CONTEXT ? running : undefined;
  return Math.min(maximum, Math.max(running ?? 0, OLLAMA_REQUESTED_CONTEXT));
}

export async function readOllamaModels(endpoint: string, timeoutMs = 2500): Promise<ModelDiscovery> {
  const parsed = await readOllamaJson(endpoint, '/api/tags', timeoutMs) as { models?: Array<{ name: string }> };
  if (!Array.isArray(parsed?.models) || parsed.models.some(model => typeof model?.name !== 'string')) throw new Error('The endpoint responded, but it is not an Ollama model API.');
  const running = new Map<string, number>();
  try {
    const ps = await readOllamaJson(endpoint, '/api/ps', timeoutMs) as { models?: Array<{ name: string; context_length?: number }> };
    for (const model of ps.models ?? []) {
      const limit = validContextWindow(model.context_length);
      if (limit) running.set(model.name, limit);
    }
  } catch { /* Older servers may not report allocations. */ }
  const maximums: Array<number | undefined> = new Array(parsed.models.length).fill(undefined);
  const lookupLimit = Math.min(parsed.models.length, MAX_OLLAMA_SHOW_LOOKUPS);
  let nextIndex = 0;
  await Promise.all(Array.from({ length: Math.min(OLLAMA_SHOW_CONCURRENCY, lookupLimit) }, async () => {
    while (nextIndex < lookupLimit) {
      const current = nextIndex++;
      maximums[current] = await readOllamaMaxContext(endpoint, parsed.models![current].name, timeoutMs);
    }
  }));
  return { models: parsed.models.map((model, index) => {
    const contextWindow = ollamaContextWindow(maximums[index], running.get(model.name));
    return { id: model.name, name: model.name, ...(contextWindow ? { contextWindow } : {}) };
  }), fetchedAt: new Date().toISOString(), cached: false };
}

function validContextWindow(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 100_000_000 ? value : undefined;
}

/** Fetch every page using provider APIs. Never return provider response bodies in errors. */
export async function discoverModels(id: ProviderId, endpoint: string, apiKey?: string, workspaceId?: string): Promise<ModelDiscovery> {
  endpoint = validateEndpoint(id, endpoint);
  if (id === 'ollama') return readOllamaModels(endpoint);
  if (id !== 'compatible' && !apiKey) throw new Error('Enter an API key first.');
  const headers: Record<string, string> = {};
  if (id === 'anthropic') {
    headers['x-api-key'] = apiKey!;
    headers['anthropic-version'] = '2023-06-01';
    // An organization-level key lists models only inside a workspace, like every other request it makes.
    const workspace = workspaceId?.trim();
    if (workspace) {
      if (!WORKSPACE_ID.test(workspace)) throw new KeyRefusedError('Enter the workspace ID exactly as the Anthropic Console shows it (letters, numbers, - and _ only).');
      headers['anthropic-workspace-id'] = workspace;
    }
  } else if (id === 'google') headers['x-goog-api-key'] = apiKey!;
  else if (apiKey) headers.Authorization = `Bearer ${apiKey}`;
  const models = new Map<string, ModelOption>();
  const voiceRealtime = new Set<string>();
  const voiceStt = new Set<string>();
  const voiceTts = new Set<string>();
  let cursor = '';
  const seen = new Set<string>();
  const signal = AbortSignal.timeout(20000);
  for (let page = 0; page < 100; page++) {
    const url = new URL(`${endpoint}/models`);
    if (id === 'anthropic') { url.searchParams.set('limit', '1000'); if (cursor) url.searchParams.set('after_id', cursor); }
    if (id === 'google') { url.searchParams.set('pageSize', '100'); if (cursor) url.searchParams.set('pageToken', cursor); }
    let response: Response;
    try {
      response = await fetch(url, { headers, redirect: 'error', signal });
    } catch { throw new Error('Could not reach the provider. Check the endpoint, network, and whether the local server is running.'); }
    if (!response.ok) throw await modelDiscoveryError(response, id);
    const body = await response.json() as ModelPage;
    if (!Array.isArray(body.data ?? body.models)) throw new Error('The endpoint did not return a model list.');
    if (id === 'google') {
      for (const model of body.models ?? []) {
        const modelId = model.name.replace(/^models\//, '');
        if (model.supportedGenerationMethods?.includes('bidiGenerateContent')) {
          voiceRealtime.add(modelId);
        }
        if (!model.supportedGenerationMethods?.includes('generateContent')) continue;
        const contextWindow = validContextWindow(model.inputTokenLimit);
        models.set(modelId, { id: modelId, name: model.displayName ?? modelId, ...(contextWindow ? { contextWindow } : {}) });
      }
    } else {
      for (const model of body.data ?? []) {
        // Track voice/realtime models separately so chat ModelPicker stays clean while Voice discovers them.
        if (/realtime/i.test(model.id)) { voiceRealtime.add(model.id); continue; }
        if (/(whisper|transcribe)/i.test(model.id)) { voiceStt.add(model.id); continue; }
        if (/tts/i.test(model.id)) { voiceTts.add(model.id); continue; }
        // Provider lists also contain embeddings, image, moderation, and legacy completion models.
        if (/(embedding|dall-e|moderation|^gpt-image|^sora|^text-|^davinci|^babbage)/i.test(model.id)) continue;
        const contextWindow = validContextWindow(id === 'anthropic' ? model.max_input_tokens : model.context_length);
        models.set(model.id, { id: model.id, name: model.display_name ?? model.id, ...(contextWindow ? { contextWindow } : {}) });
      }
    }
    const next = id === 'google' ? body.nextPageToken : body.has_more ? body.last_id : undefined;
    if (!next) {
      const voiceModels = (voiceRealtime.size || voiceStt.size || voiceTts.size)
        ? {
            realtime: [...voiceRealtime].sort(),
            stt: [...voiceStt].sort(),
            tts: [...voiceTts].sort(),
          }
        : undefined;
      return {
        models: [...models.values()].sort((a, b) => a.id.localeCompare(b.id)),
        fetchedAt: new Date().toISOString(),
        cached: false,
        ...(voiceModels ? { voiceModels } : {}),
      };
    }
    if (seen.has(next)) throw new Error('The provider returned a repeated model page.');
    seen.add(next); cursor = next;
  }
  throw new Error('The provider returned too many model pages.');
}

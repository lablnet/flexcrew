import { describe, expect, it } from 'vitest';
import {
  describeProviderError, errorOpensModelSettings, MODEL_SETTINGS_PATH, turnErrorMessage,
} from '../../../src/services/llm/providerErrors.js';

/** The text LangChain shows for an Anthropic API error: status, the JSON body, then a docs link. */
const langchainAnthropic = (status: number, type: string, message: string) =>
  new Error(`${status} ${JSON.stringify({ type: 'error', error: { type, message }, request_id: 'req_1' })} Troubleshooting URL: https://docs.langchain.com/oss/javascript/langchain/errors/MODEL_AUTHENTICATION/`);

/** An SDK error object with status and body fields, as the Anthropic and OpenAI SDKs throw them. */
const sdkError = (status: number, body: Record<string, unknown>) =>
  Object.assign(new Error(`${status} status code`), { status, error: body });

describe('describeProviderError', () => {
  it('explains an organization-level Anthropic key that needs a workspace, and points to the field', () => {
    const error = langchainAnthropic(400, 'invalid_request_error',
      'This API key is not scoped to a workspace, so this request must include the anthropic-workspace-id header with the ID of the workspace to use.');
    const advice = describeProviderError(error, 'anthropic:claude-opus-5-5');
    expect(advice?.kind).toBe('workspace');
    expect(advice?.message).toContain('workspace ID');
    expect(advice?.message).toContain(MODEL_SETTINGS_PATH);
  });

  it('tells a wrong workspace ID apart from a key that needs one', () => {
    // The reply Anthropic gave for a working key sent with a made-up workspace ID (checked against the live API).
    const error = langchainAnthropic(400, 'invalid_request_error', 'anthropic-workspace-id header must be a valid workspace ID.');
    const advice = describeProviderError(error, 'anthropic:claude-sonnet-5-5');
    expect(advice?.kind).toBe('workspace-invalid');
    expect(advice?.message).toContain("doesn't recognise the workspace ID");
    expect(advice?.message).not.toContain('whole organization');
  });

  it('explains a refused key without repeating the raw reply', () => {
    const advice = describeProviderError(langchainAnthropic(401, 'authentication_error', 'invalid x-api-key'), 'anthropic:claude-fable-5');
    expect(advice).toEqual({ kind: 'auth', message: expect.stringContaining('Anthropic refused the API key') });
    expect(advice?.message).not.toContain('{');
  });

  it('names the provider from the model id', () => {
    expect(describeProviderError(sdkError(401, { error: { code: 'invalid_api_key', message: 'Incorrect API key' } }), 'openai:gpt-5.5')?.message)
      .toContain('OpenAI refused the API key');
    expect(describeProviderError(sdkError(401, {}), undefined)?.message).toContain('The model provider');
  });

  it('recognises no credits on Anthropic and an exhausted OpenAI quota', () => {
    expect(describeProviderError(langchainAnthropic(400, 'invalid_request_error', 'Your credit balance is too low to access the Anthropic API.'), 'anthropic:x')?.kind).toBe('credits');
    expect(describeProviderError(sdkError(429, { error: { type: 'insufficient_quota' } }), 'openai:x')?.kind).toBe('credits');
  });

  it('tells rate limits, overload, permission and a missing model apart', () => {
    expect(describeProviderError(langchainAnthropic(429, 'rate_limit_error', 'slow down'), 'anthropic:x')?.kind).toBe('rate-limit');
    expect(describeProviderError(langchainAnthropic(529, 'overloaded_error', 'Overloaded'), 'anthropic:x')?.kind).toBe('overloaded');
    expect(describeProviderError(langchainAnthropic(403, 'permission_error', 'no'), 'anthropic:x')?.kind).toBe('permission');
    const missing = describeProviderError(langchainAnthropic(404, 'not_found_error', 'model: claude-nope'), 'anthropic:claude-nope');
    expect(missing?.kind).toBe('model-missing');
    expect(missing?.message).toContain('"claude-nope"');
  });

  it('recognises a Gemini key Google rejects', () => {
    const gemini = new Error('[GoogleGenerativeAI Error]: Error fetching: [400 Bad Request] API key not valid. Please pass a valid API key. [{"reason":"API_KEY_INVALID"}]');
    expect(describeProviderError(gemini, 'google:gemini-3.5-flash')?.message).toContain('Google Gemini refused the API key');
  });

  it('explains saved keys that cannot be unlocked', () => {
    const error = new Error("Failed to initialize model 'anthropic:claude-fable-5': Saved credentials could not be unlocked. Check your system keyring.");
    expect(describeProviderError(error, 'anthropic:claude-fable-5')?.kind).toBe('credentials-locked');
  });

  it('leaves errors it does not recognise alone', () => {
    expect(describeProviderError(new Error('ENOENT: no such file'), 'anthropic:x')).toBeUndefined();
    expect(describeProviderError(sdkError(500, {}), 'anthropic:x')).toBeUndefined();
    expect(turnErrorMessage(new Error('Tool failed'), 'anthropic:x')).toBe('Tool failed');
  });
});

describe('errorOpensModelSettings', () => {
  it('is true only for messages that send the user to the model settings', () => {
    expect(errorOpensModelSettings(turnErrorMessage(langchainAnthropic(401, 'authentication_error', 'x'), 'anthropic:x'))).toBe(true);
    expect(errorOpensModelSettings(turnErrorMessage(langchainAnthropic(529, 'overloaded_error', 'x'), 'anthropic:x'))).toBe(false);
    expect(errorOpensModelSettings('Something else went wrong')).toBe(false);
  });
});

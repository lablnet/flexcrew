import { isCloudModelName, localModelEndpoint, privateModelProvider, type PrivacyConfiguration, type PrivateModeReadiness } from '@flexcrew/core/services/privacy/policy.js';

/** Probe the server afresh, not the model-discovery cache. No user content is sent during this check. */
export async function checkPrivateModel(config: PrivacyConfiguration, fetcher: typeof fetch = fetch, apiKey?: string): Promise<PrivateModeReadiness> {
  const model = config.privateModel;
  const provider = privateModelProvider(config);
  const unavailable = (message: string): PrivateModeReadiness => ({ ready: false, model, message });
  if (!provider) return unavailable('Configure and save an enabled local Ollama or OpenAI-compatible model in Models & providers first. Cloud CLI agents and remote endpoints do not qualify.');
  const endpoint = localModelEndpoint(provider)!;
  const name = model.slice(model.indexOf(':') + 1);
  // Resolve localhost without DNS or system proxy settings; only the loopback inference server is contacted.
  if (endpoint.hostname === 'localhost') endpoint.hostname = '127.0.0.1';
  const base = endpoint.href.replace(/\/$/, '');
  const url = provider.id === 'ollama' ? `${base.replace(/\/(?:api(?:\/tags)?|v1)$/, '')}/api/tags` : `${base}/models`;
  try {
    const response = await fetcher(url, { redirect: 'error', signal: AbortSignal.timeout(5000), ...(apiKey ? { headers: { Authorization: `Bearer ${apiKey}` } } : {}) });
    if (!response.ok) return unavailable('The local model server did not accept the readiness check. Start it and check its configuration.');
    // Bound the response before parsing: a local service remains an untrusted boundary.
    const reader = response.body?.getReader();
    if (!reader) return unavailable('The local server returned no model list.');
    let text = '';
    let bytes = 0;
    const decoder = new TextDecoder();
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        bytes += value.byteLength;
        if (bytes > 4 * 1024 * 1024) { await reader.cancel(); return unavailable('The local server returned an oversized model list.'); }
        text += decoder.decode(value, { stream: true });
      }
    } finally { reader.releaseLock(); }
    text += decoder.decode();
    const body = JSON.parse(text) as { models?: Array<{ name?: string; size?: number; remote_model?: string; remote_host?: string }>; data?: Array<{ id?: string }> };
    const installed = provider.id === 'ollama'
      ? body.models?.some(item => item.name === name && typeof item.size === 'number' && item.size > 0 && !item.remote_model && !item.remote_host && !isCloudModelName(item.name))
      : body.data?.some(item => item.id === name);
    return installed ? { ready: true, model, message: 'The configured local server is running and reports this model as available.' }
      : unavailable('The selected model is not installed or available locally. Download or load it in your local model server, then check again.');
  } catch {
    return unavailable('The local model server could not be verified. Start the server with the installed model, then check again.');
  }
}

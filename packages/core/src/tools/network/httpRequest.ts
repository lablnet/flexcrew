import { z } from 'zod';
import { CoreTool } from '../base.js';
import { requestApproval } from '../../services/agent/approval.js';
import { privacyConfiguration } from '../../services/privacy/runtime.js';
import { parseBrowserUrl } from '../../services/browser/background/urlGuard.js';

const httpRequestSchema = z.object({
  url: z.string().describe('URL to request (http or https)'),
  method: z.enum(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD']).optional().describe('HTTP method, defaults to GET'),
  headers: z.record(z.string(), z.string()).optional().describe('Optional request headers'),
  body: z.string().optional().describe('Optional request body for POST/PUT/PATCH'),
  timeout_seconds: z.number().optional().describe('Request timeout in seconds, defaults to 15'),
});

export class HttpRequestTool extends CoreTool<typeof httpRequestSchema> {
  name = 'http_request';
  description =
    'Send an HTTP request (GET, POST, etc.). Useful for health checks against localhost after starting a dev server.';
  schema = httpRequestSchema;

  async _call({
    url,
    method = 'GET',
    headers = {},
    body,
    timeout_seconds = 15,
  }: z.infer<typeof httpRequestSchema>): Promise<string> {
    if (privacyConfiguration().privateMode) {
      return '[DENIED] HTTP requests are unavailable in private mode.';
    }
    try {
      parseBrowserUrl(url);
    } catch (e: unknown) {
      return `[DENIED] ${e instanceof Error ? e.message : String(e)}`;
    }
    const [approved, message] = await requestApproval('shell', `${method} ${url}`);
    if (!approved) {
      return `[DENIED BY USER] ${message || 'HTTP request was denied.'}`;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout_seconds * 1000);
    try {
      const response = await fetch(url, {
        method,
        headers,
        body: body && method !== 'GET' && method !== 'HEAD' ? body : undefined,
        signal: controller.signal,
      });

      const text = await response.text();
      const preview = text.slice(0, 8000);
      const truncated = text.length > preview.length ? `\n... [truncated, ${text.length} chars total]` : '';

      return [
        `[OK] ${method} ${url}`,
        `Status: ${response.status} ${response.statusText}`,
        'Body:',
        preview + truncated,
      ].join('\n');
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : String(e);
      if (msg.includes('abort')) {
        return `[TIMEOUT] Request exceeded ${timeout_seconds}s`;
      }
      return `[ERROR] HTTP request failed: ${msg}`;
    } finally {
      clearTimeout(timer);
    }
  }
}
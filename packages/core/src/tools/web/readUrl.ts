import { z } from 'zod';
import { withPrivateWebAccess } from '../../services/privacy/webAccess.js';
import { classifyBrowserUrl } from '../../services/browser/background/urlGuard.js';
import { CoreTool } from '../base.js';

const MAX_REDIRECTS = 5;
const MAX_RESPONSE_BYTES = 2 * 1024 * 1024;
const REQUEST_TIMEOUT_MS = 15_000;

const readUrlSchema = z.object({
  url: z.string().url().describe('The HTTP/HTTPS URL to fetch content from')
});

function cleanHtml(html: string): string {
  let cleaned = html.replace(/<(head|script|style|svg|noscript)[^>]*>([\s\S]*?)<\/\1>/gi, '');
  cleaned = cleaned.replace(/<(p|div|br|li|h1|h2|h3|h4|h5|h6|tr)[^>]*>/gi, '\n');
  cleaned = cleaned.replace(/<[^>]+>/g, ' ');
  cleaned = cleaned
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/g, "'")
    .replace(/&nbsp;/g, ' ');
  cleaned = cleaned.replace(/[ \t]+/g, ' ');
  cleaned = cleaned.replace(/\n\s*\n+/g, '\n\n');
  return cleaned.trim();
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) return (await response.text()).slice(0, maxBytes);
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (total < maxBytes) {
      const { done, value } = await reader.read();
      if (done) break;
      const remaining = maxBytes - total;
      const slice = value.byteLength > remaining ? value.subarray(0, remaining) : value;
      chunks.push(slice);
      total += slice.byteLength;
      if (value.byteLength >= remaining) break;
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return Buffer.concat(chunks).toString('utf-8');
}

export class ReadUrlTool extends CoreTool<typeof readUrlSchema> {
  name = 'read_url';
  description = 'Fetch the clean text/markdown content of a given web page or documentation URL.';
  schema = readUrlSchema;

  async _call({ url }: z.infer<typeof readUrlSchema>): Promise<string> {
    return withPrivateWebAccess('Reading web pages', async () => {
      try {
        let currentUrl = url;
        let response: Response | null = null;
        for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
          const target = await classifyBrowserUrl(currentUrl);
          if (target.local) {
            return `[DENIED] Refusing to fetch local or private network address: ${currentUrl}`;
          }
          response = await fetch(target.url, {
            redirect: 'manual',
            signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
            headers: {
              'User-Agent': 'Mozilla/5.0 (compatible; FlexCrewBot/1.0;)',
              Connection: 'close',
            }
          });
          if (response.status >= 300 && response.status < 400) {
            const location = response.headers.get('location');
            await response.body?.cancel().catch(() => {});
            if (!location) break;
            if (hop === MAX_REDIRECTS) {
              return `[ERROR] Too many redirects while fetching ${url}`;
            }
            currentUrl = new URL(location, target.url).toString();
            continue;
          }
          break;
        }

        if (!response || !response.ok) {
          return `[ERROR] Failed to fetch URL. HTTP Status: ${response?.status ?? 'unknown'} ${response?.statusText ?? ''}`.trim();
        }

        const contentType = response.headers.get('content-type') || '';
        const text = await readBoundedText(response, MAX_RESPONSE_BYTES);

        if (contentType.includes('text/html')) {
          const cleaned = cleanHtml(text);
          if (cleaned.length === 0) {
            return `Fetched HTML page from ${url} but it has no readable text content.`;
          }
          return `[Content from ${url}]\n\n${cleaned.slice(0, 50000)}`; // limit content size to avoid overloading LLM context
        }

        return `[Content from ${url}]\n\n${text.slice(0, 50000)}`;
      } catch (e: unknown) {
        const msg = e instanceof Error ? e.message : String(e);
        return `[ERROR] Network request failed: ${msg}`;
      }
    });
  }
}

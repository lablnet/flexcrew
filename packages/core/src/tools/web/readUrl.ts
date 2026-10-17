import { z } from 'zod';
import { withPrivateWebAccess } from '../../services/privacy/webAccess.js';
import { CoreTool } from '../base.js';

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

export class ReadUrlTool extends CoreTool<typeof readUrlSchema> {
  name = 'read_url';
  description = 'Fetch the clean text/markdown content of a given web page or documentation URL.';
  schema = readUrlSchema;

  async _call({ url }: z.infer<typeof readUrlSchema>): Promise<string> {
    return withPrivateWebAccess('Reading web pages', async () => {
      try {
        const response = await fetch(url, {
          headers: {
            'User-Agent': 'Mozilla/5.0 (compatible; FlexCrewBot/1.0;)'
          }
        });

        if (!response.ok) {
          return `[ERROR] Failed to fetch URL. HTTP Status: ${response.status} ${response.statusText}`;
        }

        const contentType = response.headers.get('content-type') || '';
        const text = await response.text();

        if (contentType.includes('text/html')) {
          const cleaned = cleanHtml(text);
          if (cleaned.length === 0) {
            return `Fetched HTML page from ${url} but it has no readable text content.`;
          }
          return `[Content from ${url}]\n\n${cleaned.slice(0, 50000)}`; // limit content size to avoid overloading LLM context
        }

        return `[Content from ${url}]\n\n${text.slice(0, 50000)}`;
      } catch (e: any) {
        return `[ERROR] Network request failed: ${e.message || e}`;
      }
    });
  }
}

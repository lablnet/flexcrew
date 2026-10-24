import { WebSearchAdapter, WebSearchResult } from '../../../types/web.js';

export class DuckDuckGoAdapter implements WebSearchAdapter {
  name = 'duckduckgo';

  async isAvailable(): Promise<boolean> {
    return true;
  }

  async search(query: string, maxResults: number = 10, region: string = 'wt-wt'): Promise<WebSearchResult[]> {
    const results: WebSearchResult[] = [];
    const url = `https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`;

    try {
      const response = await fetch(url, {
        signal: AbortSignal.timeout(15_000),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36',
          'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
          Connection: 'close',
        }
      });

      if (!response.ok) {
        throw new Error(`DuckDuckGo request failed: ${response.status} ${response.statusText}`);
      }

      const html = await response.text();

      // Find result blocks
      const resultBlockRegex = /<div class="[^"]*result[^"]*">([\s\S]*?)<\/div>\s*<\/div>/g;
      let match;

      while ((match = resultBlockRegex.exec(html)) !== null && results.length < maxResults) {
        const blockHtml = match[1];

        // Extract href and title from result__url
        const urlMatch = /<a class="[^"]*result__url[^"]*"[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/.exec(blockHtml);
        if (!urlMatch) continue;

        let href = urlMatch[1];
        let title = urlMatch[2];

        // Extract snippet
        const snippetMatch = /<a class="[^"]*result__snippet[^"]*"[^>]*>([\s\S]*?)<\/a>/.exec(blockHtml);
        let snippet = snippetMatch ? snippetMatch[1] : '';

        // Decode URL redirects if needed (DuckDuckGo uses proxy links like /l/?kh=-1&uddg=https%3A%2F%2F...)
        if (href.startsWith('//')) {
          href = 'https:' + href;
        } else if (href.startsWith('/l/?')) {
          try {
            const parsedUrl = new URL('https://html.duckduckgo.com' + href);
            const uddg = parsedUrl.searchParams.get('uddg');
            if (uddg) {
              href = decodeURIComponent(uddg);
            }
          } catch (e) {
            // ignore
          }
        }

        // Clean HTML tags and decode entities
        title = this.cleanText(title);
        snippet = this.cleanText(snippet);

        if (title && href) {
          results.push({
            title,
            url: href,
            snippet: snippet.slice(0, 400),
            source: this.name
          });
        }
      }
    } catch (e) {
      // A failed request is not "no results": the tool must be able to tell the user why.
      throw e instanceof Error ? e : new Error(String(e));
    }

    return results;
  }

  async searchWithFallback(query: string, maxResults: number = 10): Promise<WebSearchResult[]> {
    try {
      return await this.search(query, maxResults);
    } catch (e) {
      return [];
    }
  }

  private cleanText(text: string): string {
    return text
      .replace(/<[^>]*>/g, '') // strip HTML tags
      .replace(/&amp;/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&#x27;/g, "'")
      .replace(/&#39;/g, "'")
      .replace(/\s+/g, ' ')
      .trim();
  }
}

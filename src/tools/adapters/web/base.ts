export interface WebSearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
}

export interface WebSearchAdapter {
  name: string;
  search(query: string, maxResults?: number, region?: string): Promise<WebSearchResult[]>;
  isAvailable(): Promise<boolean>;
  searchWithFallback(query: string, maxResults?: number): Promise<WebSearchResult[]>;
}

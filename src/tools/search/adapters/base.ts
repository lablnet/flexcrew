import * as path from 'path';

export interface SearchResult {
  path: string;
  line: number;
  content: string;
  matchType: 'text' | 'symbol' | 'filename' | 'semantic';
}

export interface SearchAdapter {
  name: string;
  search(
    query: string,
    root: string,
    globPattern?: string,
    maxResults?: number,
    caseSensitive?: boolean
  ): Promise<SearchResult[]>;
  isAvailable(): Promise<boolean>;
}

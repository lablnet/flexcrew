import { WebSearchAdapter } from '../../../types/web.js';
import { DuckDuckGoAdapter } from './duckduckgo.js';

export function getWebSearchAdapter(preferred?: string): WebSearchAdapter {
  if (preferred === 'duckduckgo' || !preferred) {
    return new DuckDuckGoAdapter();
  }
  
  // Future: add more providers here (google, bing, tavily, brave, etc)
  return new DuckDuckGoAdapter();
}

export function getDefaultWebSearchAdapter(): WebSearchAdapter {
  return getWebSearchAdapter();
}

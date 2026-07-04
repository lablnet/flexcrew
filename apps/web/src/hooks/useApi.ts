import { useMemo } from 'react';
import { ApiClient } from '../lib/api.js';
import { supabase } from '../lib/supabase.js';

/** One API client per app instance; it asks Supabase for the freshest token on every call. */
export const apiClient = new ApiClient(async () => (await supabase.auth.getSession()).data.session?.access_token ?? null);

export function useApi(): ApiClient {
  return useMemo(() => apiClient, []);
}

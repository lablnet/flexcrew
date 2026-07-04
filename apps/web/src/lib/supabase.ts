import { createClient } from '@supabase/supabase-js';
import { env } from './env.js';

/** Browser Supabase client. Handles signup, login, password reset and token refresh. */
export const supabase = createClient(env.supabaseUrl, env.supabaseAnonKey);

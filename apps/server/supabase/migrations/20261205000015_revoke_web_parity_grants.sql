-- Server-only tables: browsers never reach them through PostgREST. Desktop auth tables had RLS but no revoke.
revoke all on public.desktop_auth_codes, public.desktop_sessions, public.run_steering from anon, authenticated;
create policy run_steering_owner on public.run_steering for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

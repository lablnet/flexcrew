-- OAuth (authorization code + PKCE) for hosted connectors. `oauth` holds encrypted JSON: endpoints, client and tokens.
alter table public.connectors add column if not exists oauth text;

create table public.connector_oauth_states (
  state text primary key,
  connector_id uuid not null references public.connectors (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  verifier text not null,
  redirect_uri text not null,
  created_at timestamptz not null default now()
);
create index connector_oauth_states_created_idx on public.connector_oauth_states (created_at);
alter table public.connector_oauth_states enable row level security;
create policy connector_oauth_states_owner on public.connector_oauth_states for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.connector_oauth_states from anon, authenticated;

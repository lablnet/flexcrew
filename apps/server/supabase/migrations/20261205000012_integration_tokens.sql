-- Personal access tokens for outside services (GitHub), encrypted like provider keys. One per service.
create table public.integration_tokens (
  user_id uuid not null references auth.users (id) on delete cascade,
  service text not null check (service in ('github')),
  secret text not null,
  last4 text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, service)
);
alter table public.integration_tokens enable row level security;
create policy integration_tokens_owner on public.integration_tokens for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.integration_tokens from anon, authenticated;

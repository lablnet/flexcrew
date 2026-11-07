-- Tokens a user's agent runs used per UTC day, for the optional daily limit.
create table public.usage_daily (
  user_id uuid not null references auth.users (id) on delete cascade,
  day date not null,
  input_tokens bigint not null default 0,
  output_tokens bigint not null default 0,
  primary key (user_id, day)
);
alter table public.usage_daily enable row level security;
create policy usage_daily_owner on public.usage_daily for select using (auth.uid() = user_id);
revoke all on public.usage_daily from anon, authenticated;

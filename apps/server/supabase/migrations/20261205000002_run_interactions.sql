-- Approvals and questions a run waits on. The instance that owns the run polls this table, so the user's
-- answer can arrive at any API instance.
alter table public.run_events drop constraint if exists run_events_type_check;
alter table public.run_events add constraint run_events_type_check check (type in ('delta', 'message', 'title', 'done', 'error', 'interaction'));

create table public.run_interactions (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.runs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('approval', 'question')),
  title text not null check (char_length(title) <= 300),
  details text not null default '' check (char_length(details) <= 20000),
  options jsonb not null default '[]'::jsonb,
  status text not null default 'pending' check (status in ('pending', 'answered', 'expired')),
  answer text,
  created_at timestamptz not null default now(),
  answered_at timestamptz
);
create index run_interactions_run_idx on public.run_interactions (run_id, status);
alter table public.run_interactions enable row level security;
create policy run_interactions_owner on public.run_interactions for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.run_interactions from anon, authenticated;

-- "ask": confirm file writes, deletes, commands and connector calls in chat. "auto": run them without asking.
alter table public.user_preferences add column if not exists approval_mode text not null default 'ask' check (approval_mode in ('ask', 'auto'));

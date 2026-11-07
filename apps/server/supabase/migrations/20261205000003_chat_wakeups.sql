-- A reminder the agent set for itself: at due_at the chat gets a new message and a new run starts.
create table public.chat_wakeups (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  model text not null,
  mode text not null default 'chat',
  note text not null check (char_length(note) between 1 and 1000),
  due_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'fired', 'cancelled')),
  created_at timestamptz not null default now(),
  fired_at timestamptz
);
-- One waiting wake-up per chat; scheduling a new one replaces the old.
create unique index chat_wakeups_one_pending on public.chat_wakeups (chat_id) where status = 'pending';
create index chat_wakeups_due_idx on public.chat_wakeups (due_at) where status = 'pending';
alter table public.chat_wakeups enable row level security;
create policy chat_wakeups_owner on public.chat_wakeups for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.chat_wakeups from anon, authenticated;

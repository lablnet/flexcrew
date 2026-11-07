-- A read-only link to a chat. The token is the secret; revoking deletes the row.
create table public.chat_shares (
  token text primary key,
  chat_id uuid not null unique references public.chats (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.chat_shares enable row level security;
create policy chat_shares_owner on public.chat_shares for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.chat_shares from anon, authenticated;

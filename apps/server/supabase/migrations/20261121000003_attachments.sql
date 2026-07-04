-- Files and images users attach to messages. Bytes live in object storage; this table is the ownership record.
create table public.attachments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  message_id uuid references public.chat_messages (id) on delete set null,
  name text not null check (char_length(name) between 1 and 200),
  mime text not null,
  kind text not null check (kind in ('image', 'file')),
  size bigint not null check (size >= 0),
  created_at timestamptz not null default now()
);
create index attachments_user_idx on public.attachments (user_id, created_at desc);
create index attachments_message_idx on public.attachments (message_id);

alter table public.attachments enable row level security;
create policy attachments_owner on public.attachments for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

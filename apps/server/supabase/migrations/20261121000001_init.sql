-- FlexCrew web backend: profiles, BYOK keys, workspaces, chats, runs.
-- The API connects as a trusted role and scopes every query by user_id; RLS below is defense in depth
-- (it protects the data if these tables are ever reached through PostgREST or another client).

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  email text,
  display_name text,
  created_at timestamptz not null default now()
);

-- Bring-your-own-key provider credentials. `secret` is AES-256-GCM ciphertext ("iv.tag.data", base64).
create table public.provider_keys (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  provider text not null check (provider in ('openai', 'anthropic', 'google', 'ollama', 'compatible')),
  secret text,
  last4 text,
  base_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, provider)
);

create table public.workspaces (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  quota_bytes bigint not null default 104857600,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index workspaces_user_idx on public.workspaces (user_id, created_at desc);

create table public.chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  workspace_id uuid references public.workspaces (id) on delete set null,
  title text not null default 'New chat' check (char_length(title) <= 200),
  model text,
  pinned boolean not null default false,
  archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  last_message_at timestamptz
);
create index chats_user_idx on public.chats (user_id, archived, pinned desc, coalesce(last_message_at, created_at) desc);

create table public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  seq bigint generated always as identity,
  -- Mirrors the UI's ChatMessage: user | assistant | system | tool | activity.
  role text not null check (role in ('user', 'assistant', 'system', 'tool', 'activity')),
  kind text check (kind in ('text', 'markdown', 'diff', 'output')),
  content text not null default '',
  meta jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  content_tsv tsvector generated always as (to_tsvector('simple', coalesce(content, ''))) stored
);
create index chat_messages_chat_idx on public.chat_messages (chat_id, seq);
create index chat_messages_search_idx on public.chat_messages using gin (content_tsv);

create table public.runs (
  id uuid primary key default gen_random_uuid(),
  chat_id uuid not null references public.chats (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null default 'running' check (status in ('running', 'completed', 'failed', 'cancelled')),
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz
);
create index runs_chat_idx on public.runs (chat_id, started_at desc);

-- Row level security: owners only.
alter table public.profiles enable row level security;
alter table public.provider_keys enable row level security;
alter table public.workspaces enable row level security;
alter table public.chats enable row level security;
alter table public.chat_messages enable row level security;
alter table public.runs enable row level security;

create policy profiles_owner on public.profiles for all using (auth.uid() = id) with check (auth.uid() = id);
create policy provider_keys_owner on public.provider_keys for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy workspaces_owner on public.workspaces for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy chats_owner on public.chats for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy chat_messages_owner on public.chat_messages for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy runs_owner on public.runs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Secrets must never be readable through the public API, even by their owner.
revoke all on public.provider_keys from anon, authenticated;

-- Private object storage for workspace files (S3 protocol, accessed only by the API).
insert into storage.buckets (id, name, public) values ('workspaces', 'workspaces', false) on conflict (id) do nothing;

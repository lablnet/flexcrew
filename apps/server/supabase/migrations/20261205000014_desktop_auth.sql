-- "Continue in browser" sign-in for the desktop app (docs/chat-sync.md). Only hashes are stored.
create table public.desktop_auth_codes (
  code_hash text primary key,
  user_id uuid not null references auth.users (id) on delete cascade,
  challenge text not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.desktop_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  token_hash text not null unique,
  device_name text not null default 'FlexCrew Desktop' check (char_length(device_name) <= 100),
  created_at timestamptz not null default now(),
  last_used_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index desktop_sessions_user_idx on public.desktop_sessions (user_id, created_at desc);
alter table public.desktop_auth_codes enable row level security;
alter table public.desktop_sessions enable row level security;

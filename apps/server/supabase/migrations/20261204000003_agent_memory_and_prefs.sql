-- Agent memories, user agent preferences, Cowork projects, and schedule run logs.

create table public.memories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  content text not null check (char_length(content) between 1 and 4000),
  scope text not null default 'global' check (scope in ('global', 'workspace')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index memories_user_idx on public.memories (user_id, created_at desc);

create table public.user_preferences (
  user_id uuid primary key references auth.users (id) on delete cascade,
  system_prompt text not null default '',
  max_steps int not null default 12 check (max_steps between 1 and 50),
  private_mode_default boolean not null default false,
  auto_title_enabled boolean not null default true,
  updated_at timestamptz not null default now()
);

create table public.projects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 160),
  description text not null default '',
  instructions text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index projects_user_idx on public.projects (user_id, updated_at desc);

create table public.schedule_runs (
  id uuid primary key default gen_random_uuid(),
  schedule_id uuid not null references public.schedules (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  status text not null check (status in ('completed', 'failed')),
  output text not null default '',
  webhook_status int,
  started_at timestamptz not null default now(),
  finished_at timestamptz not null default now()
);
create index schedule_runs_schedule_idx on public.schedule_runs (schedule_id, started_at desc);

alter table public.memories enable row level security;
alter table public.user_preferences enable row level security;
alter table public.projects enable row level security;
alter table public.schedule_runs enable row level security;

create policy memories_owner on public.memories for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy user_preferences_owner on public.user_preferences for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy projects_owner on public.projects for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy schedule_runs_owner on public.schedule_runs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

revoke all on public.memories from anon, authenticated;
revoke all on public.user_preferences from anon, authenticated;
revoke all on public.projects from anon, authenticated;
revoke all on public.schedule_runs from anon, authenticated;

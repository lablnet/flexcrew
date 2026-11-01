-- FlexCrew web parity tables: diagrams, designs, datasets, finance_holdings, schedules, connectors, skills.
-- All tables are owner-scoped by user_id, protected with RLS, and revoked from anon/authenticated PostgREST roles
-- so all access goes through the Express API.

create table public.diagrams (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  source text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index diagrams_user_idx on public.diagrams (user_id, updated_at desc);

create table public.designs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null check (char_length(title) between 1 and 200),
  nodes_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index designs_user_idx on public.designs (user_id, updated_at desc);

create table public.datasets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  description text not null default '',
  columns_json jsonb not null default '[]'::jsonb,
  rows_json jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index datasets_user_idx on public.datasets (user_id, updated_at desc);

create table public.finance_holdings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  symbol text not null check (char_length(symbol) between 1 and 32),
  shares double precision not null check (shares >= 0),
  avg_cost double precision not null check (avg_cost >= 0),
  price double precision not null check (price >= 0),
  currency text not null default 'USD' check (char_length(currency) = 3),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index finance_holdings_user_idx on public.finance_holdings (user_id, symbol);

create table public.schedules (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 200),
  cron text not null check (char_length(cron) between 1 and 100),
  prompt text not null check (char_length(prompt) between 1 and 10000),
  webhook_url text not null default '',
  enabled boolean not null default true,
  last_run_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index schedules_user_idx on public.schedules (user_id, created_at desc);

-- Remote MCP connectors; optional auth secret is AES-256-GCM encrypted via SecretBox.
create table public.connectors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  transport text not null check (transport in ('http', 'sse')),
  url text not null check (char_length(url) between 1 and 2048),
  secret text,
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index connectors_user_idx on public.connectors (user_id, created_at desc);

create table public.skills (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  description text not null default '',
  instructions text not null check (char_length(instructions) between 1 and 20000),
  enabled boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, name)
);
create index skills_user_idx on public.skills (user_id, name);

alter table public.diagrams enable row level security;
alter table public.designs enable row level security;
alter table public.datasets enable row level security;
alter table public.finance_holdings enable row level security;
alter table public.schedules enable row level security;
alter table public.connectors enable row level security;
alter table public.skills enable row level security;

create policy diagrams_owner on public.diagrams for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy designs_owner on public.designs for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy datasets_owner on public.datasets for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy finance_holdings_owner on public.finance_holdings for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy schedules_owner on public.schedules for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy connectors_owner on public.connectors for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
create policy skills_owner on public.skills for all using (auth.uid() = user_id) with check (auth.uid() = user_id);

revoke all on public.diagrams from anon, authenticated;
revoke all on public.designs from anon, authenticated;
revoke all on public.datasets from anon, authenticated;
revoke all on public.finance_holdings from anon, authenticated;
revoke all on public.schedules from anon, authenticated;
revoke all on public.connectors from anon, authenticated;
revoke all on public.skills from anon, authenticated;

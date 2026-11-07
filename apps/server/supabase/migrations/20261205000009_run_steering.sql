-- Messages the user added to a running turn. The run takes them before its next model call.
create table public.run_steering (
  id uuid primary key default gen_random_uuid(),
  run_id uuid not null references public.runs (id) on delete cascade,
  user_id uuid not null references auth.users (id) on delete cascade,
  text text not null check (char_length(text) between 1 and 4000),
  status text not null default 'pending' check (status in ('pending', 'taken')),
  created_at timestamptz not null default now()
);
create index run_steering_pending_idx on public.run_steering (run_id) where status = 'pending';
alter table public.run_steering enable row level security;
revoke all on public.run_steering from anon, authenticated;

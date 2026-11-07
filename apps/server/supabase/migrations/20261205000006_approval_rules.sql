-- Tools the user chose to "always allow" without asking again. One row per tool name.
create table public.approval_rules (
  user_id uuid not null references auth.users (id) on delete cascade,
  tool text not null check (char_length(tool) between 1 and 80),
  created_at timestamptz not null default now(),
  primary key (user_id, tool)
);
alter table public.approval_rules enable row level security;
create policy approval_rules_owner on public.approval_rules for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.approval_rules from anon, authenticated;

-- DataHub extraction templates: a page address plus selectors, run by hand or on an interval. Each run makes a dataset.
create table public.datahub_templates (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 120),
  url text not null check (char_length(url) between 1 and 2048),
  row_selector text not null check (char_length(row_selector) between 1 and 300),
  fields jsonb not null,
  interval_hours integer check (interval_hours between 1 and 168),
  next_run_at timestamptz,
  last_run_at timestamptz,
  last_status text,
  created_at timestamptz not null default now()
);
create index datahub_templates_due_idx on public.datahub_templates (next_run_at) where interval_hours is not null;
alter table public.datahub_templates enable row level security;
create policy datahub_templates_owner on public.datahub_templates for all using (auth.uid() = user_id) with check (auth.uid() = user_id);
revoke all on public.datahub_templates from anon, authenticated;

alter table public.datasets add column if not exists template_id uuid references public.datahub_templates (id) on delete set null;
create index datasets_template_idx on public.datasets (template_id, created_at desc) where template_id is not null;

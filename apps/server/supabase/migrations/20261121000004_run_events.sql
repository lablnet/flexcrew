-- Agent runs become observable from any API instance: events are persisted (short retention), the instance that
-- owns a run heartbeats it, and any instance can request cancellation. At most one run per chat may be active.
alter table public.runs
  add column heartbeat_at timestamptz not null default now(),
  add column cancel_requested boolean not null default false;

-- Runs left "running" by earlier versions have no owner anymore.
update public.runs set status = 'failed', error = 'Interrupted', finished_at = now() where status = 'running';

create unique index runs_one_active_per_chat on public.runs (chat_id) where status = 'running';

create table public.run_events (
  run_id uuid not null references public.runs (id) on delete cascade,
  seq integer not null,
  type text not null check (type in ('delta', 'message', 'title', 'done', 'error')),
  data jsonb not null,
  created_at timestamptz not null default now(),
  primary key (run_id, seq)
);
create index run_events_created_idx on public.run_events (created_at);

alter table public.run_events enable row level security;
create policy run_events_owner on public.run_events for select
  using (exists (select 1 from public.runs r where r.id = run_id and r.user_id = auth.uid()));

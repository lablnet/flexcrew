-- Optional per-schedule model as "provider:model". Empty means the first saved provider's default model.
alter table public.schedules add column if not exists model text not null default '' check (char_length(model) <= 200);

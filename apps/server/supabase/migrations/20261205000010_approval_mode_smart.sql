-- "smart": harmless calls (reading commands, file writes) run without asking; everything else asks.
alter table public.user_preferences drop constraint if exists user_preferences_approval_mode_check;
alter table public.user_preferences add constraint user_preferences_approval_mode_check check (approval_mode in ('ask', 'smart', 'auto'));

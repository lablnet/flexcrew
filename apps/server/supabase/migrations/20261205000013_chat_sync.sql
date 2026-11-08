-- Desktop <-> cloud chat sync (docs/chat-sync.md). Web-born chats keep working unchanged.
alter table public.chats
  add column origin text not null default 'web' check (origin in ('web', 'desktop')),
  add column sync_key text,
  add column sync_owner text,
  add column sync_lease_until timestamptz,
  add column meta_rev integer not null default 0;
create unique index chats_sync_key_idx on public.chats (user_id, sync_key) where sync_key is not null;

alter table public.chat_messages add column client_id uuid;
create unique index chat_messages_client_idx on public.chat_messages (chat_id, client_id) where client_id is not null;

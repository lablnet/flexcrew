-- Edited messages become sibling branches: every message points at its predecessor, and a chat remembers
-- which message ends the conversation currently shown. Editing a user message forks from its parent.

alter table public.chat_messages add column parent_id uuid references public.chat_messages (id) on delete cascade;
alter table public.chats add column active_leaf_id uuid references public.chat_messages (id) on delete set null;
create index chat_messages_parent_idx on public.chat_messages (chat_id, parent_id);

-- Existing chats are linear: link each message to the one before it and point the chat at the last one.
with ordered as (
  select id, lag(id) over (partition by chat_id order by seq) as previous from public.chat_messages
)
update public.chat_messages m set parent_id = ordered.previous from ordered where m.id = ordered.id;

update public.chats c set active_leaf_id = (
  select id from public.chat_messages m where m.chat_id = c.id order by m.seq desc limit 1
);

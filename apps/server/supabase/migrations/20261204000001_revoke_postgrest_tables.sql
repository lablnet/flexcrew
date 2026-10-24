-- All web application data access goes through apps/server using the database role.
-- Revoking direct PostgREST access for anon and authenticated prevents bypassing server-side
-- quota, foreign-key ownership, and run-concurrency invariants.
revoke all on public.profiles,
  public.workspaces,
  public.chats,
  public.chat_messages,
  public.runs,
  public.attachments,
  public.run_events
from anon, authenticated;

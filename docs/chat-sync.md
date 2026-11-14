# Chat sync between desktop and web (design)

Status: built end to end: server endpoints, core rules and engine, browser sign-in, desktop sync with the per-chat Sync with cloud control, resync for diverged chats, downloads into open chats, chats from other computers, and on web a "working on desktop" dot plus a composer that waits while the desktop holds the chat. Tested: unit tests, the server integration tests for sync, sign-in and the web lease (against local Supabase), a real-app `sync` group against an in-memory cloud, a `real-cloud` group (below) that signs the desktop in through the real web page and server, and a two-computer test of the engine. Not tested: two real desktops at once, and a hosted (non-local) Supabase.

## What differs today

| | Desktop | Web |
|---|---|---|
| Store | project SQLite (`sessions`, messages as `SerializedMessage` JSON) | Postgres `chats` / `chat_messages` |
| Chat key | stable string `name` | uuid |
| Message id | `additional_kwargs.flexcrew_message_id` | `chat_messages.id` uuid, tree via `parent_id`, `chats.active_leaf_id` |
| Branches | `sessions.branches_json` (id-keyed forks) | the message tree |
| Runs | local agent, local tools | server agent loop, sandbox |

The two agents cannot share a running turn: desktop tools touch the user's disk, web tools run in a Docker sandbox. So the unit of sync is the **conversation record**, never a live turn.

## Decisions

1. **Where a chat lives depends on its mode and on sign-in.**
   - Not signed in: every chat is device-only and no sync control is shown.
   - Signed in, plain **Chat** mode: cloud by default. It is stored on the server like a web chat and appears on every device; the user can switch a single chat to "This device only", which keeps its local copy and deletes the synced one after a confirmation.
   - Signed in, **Cowork, Code, Design, Diagram** (and every other mode): device-only by default. A **Sync with cloud** switch appears in the chat's menu and in the right panel header (only while signed in); turning it on uploads that chat's history after a confirmation naming the message count, turning it off offers to delete the cloud copy.
   - Finance and DataHub chats are not offered sync in the first version (their workspaces hold financial and scraped data that does not leave the device); private-mode chats and chats on a remote machine (SSH/WSL) can never sync.
   - Signing out keeps a cached copy: cloud chats stay on the device and remain readable and continuable locally. They stop syncing (marked "not synced") until the user signs in again, then upload local-only additions and download remote ones through the normal lease rules. Signing out never deletes anything on either side.
   - The rule is one pure function in core, `syncPolicy(mode, signedIn, chatChoice)` → `cloud | device | unavailable`, used by the host and the renderer so the two never disagree. The per-chat choice is stored in `sync.json`; a new Chat-mode chat takes the default, other modes default to `device`.
2. **Server is the hub, desktop is a client.** The desktop signs in with the same Supabase account (browser sign-in with PKCE, token kept in the OS credential vault through `CredentialStore`). It talks only to `apps/server` over HTTPS; it never gets a database credential.
3. **Append-only messages, identity by id.** Each message has a client-generated uuid. The desktop maps its `flexcrew_message_id` to that uuid (deterministic: uuid v5 of `<chat key>/<message id>`), so a re-upload is idempotent. Edits and forks already create new messages plus a branch record, so they sync as appends; nothing is rewritten in place.
4. **One writer at a time (lease), not merging.** A chat has `sync_owner` (`desktop:<device id>` or `web`) and a lease expiry renewed while a turn runs. Only the owner may append messages; a turn started elsewhere first takes the lease (refused while another device's turn is running; offered "take over" when the lease is stale). This removes divergent histories instead of reconciling them.
5. **Last-writer-wins only for metadata** (title, pinned, archived, model) with a per-chat `meta_rev` integer; a write names the revision it saw and gets 409 on mismatch.
6. **Local-only content is stripped before upload**, also for chats the user opted in. Never synced: attachment bytes, screenshots, tool results from the user's disk (kept as a one-line placeholder `[local output not synced]`), and anything `maskSecrets` / `redactPasswordShare` would change. A web continuation of a desktop chat therefore sees the words, not the local files.
7. **Web continues with web tools.** When the web agent continues a synced desktop chat it uses its own tools and says so in a system note; desktop tool calls in the history are shown as finished steps, not re-run.

## Data model changes (server)

```
chats
  + sync_key        text unique per user   -- desktop chat name, null for web-born chats
  + origin          text check in ('web','desktop')
  + sync_owner      text, sync_lease_until timestamptz
  + meta_rev        int not null default 0
chat_messages
  + client_id       uuid   -- unique (chat_id, client_id), drives idempotent upsert
  + seq stays the server order; created_at is the client's time (clamped to now())
```

Branches: desktop `branches_json` is converted to `parent_id` links on upload (id-keyed forks map directly onto the tree) and back on download. The conversion lives in core `services/session/conversationBranches.ts` next to the existing rules so it has one owner.

## API (new, under `/api/sync`)

- `POST /sync/chats` `{ syncKey, title, model, createdAt }` → chat id, `meta_rev`. Idempotent on `(user, syncKey)`.
- `POST /sync/chats/:id/messages` `{ afterClientId, messages[≤100] }` → accepted count. Requires the lease; dedupes on `client_id`; rejects a gap (`afterClientId` not the server's tail) with 409 and the server tail so the client resends from there.
- `GET /sync/chats?since=<cursor>` → changed chats (metadata, tail client id, `meta_rev`).
- `GET /sync/chats/:id/messages?after=<seq>` → page of messages for download.
- `POST /sync/chats/:id/lease` `{ device, takeOver? }` and `DELETE` to release.
- `PATCH /sync/chats/:id` `{ metaRev, title?, pinned?, archived? }`.

Every query is scoped by `user_id`; another user's chat is a 404 like elsewhere. Bodies are size-capped and validated with zod. A synced chat's messages go through the same `AttachmentService`-free path (text only).

## Desktop side

New core service `services/sync/` with ports so hosts supply adapters:

- `SyncRemote` port (HTTP adapter in desktop `main/sync/syncHost.ts`, tested with a fake).
- `SyncState` store: per chat `{ syncKey, remoteId, uploadedThrough, metaRev, downloadCursor }` in `$FLEXCREW_HOME/sync.json`, mode 0600, written atomically.
- `planUpload(messages, state)` pure: what to send, with the strip rules from decision 6.
- `applyDownload(history, remoteMessages)` pure: appends web messages through `ExternalTurnWriter` (never by pushing into `state.messages`), so persisted history and LangGraph state stay consistent.

The host pushes after every `agent:turn-complete` of a synced chat (debounced), polls `GET /sync/chats?since` once a minute and on window focus, and refuses to start a local turn while another device holds the lease (queue reports `not-started` with the reason). Offline: uploads queue and resume from `uploadedThrough`; nothing blocks the local chat.

## Web side

The chat list shows a "Desktop" badge for `origin = 'desktop'`. A synced chat opens like any other; sending takes the lease. If the desktop holds a running lease, the composer shows "Running on your desktop" and is disabled until it is released or expires (5 min without renewal).

## Sign-in: "Continue in browser"

No password form in the app. Settings → Account → **Continue in browser**:

1. The app makes a secret `verifier`, a hashed `challenge` and a random `state` (core `DesktopSignIn`), and opens `<web>/desktop/connect?challenge&state` in the system browser (https only; http only for localhost).
2. The web page (signed in, or the normal login first, which returns to it) shows one button, **Continue to FlexCrew Desktop**. It calls `POST /api/desktop-auth/authorize` and the browser goes back to the app with `flexcrew://auth/callback?code&state`.
3. The app accepts the link only if `state` matches the sign-in it started (no matching sign-in: nothing happens, and it works while a task runs), then sends `code` + `verifier` to `POST /api/desktop-auth/token`. The code is single use and lives two minutes.
4. The server returns a device token (`fcd_…`, 90 days, renewed by use, stored hashed). The app keeps it in the OS credential vault; the renderer never sees it. A desktop token can reach only `/sync`, `/auth/me` and its own session list: not provider keys, workspaces or account deletion, and it cannot mint further tokens.
5. Sign out revokes that token on the server (best effort when offline) and removes it locally; downloaded chats stay.

Configuration: the desktop reads `FLEXCREW_WEB_URL` and `FLEXCREW_API_URL`. If either is unset the Account page says sign-in is not set up in this build.

## Failure and security notes

- Token theft: the desktop token is a normal Supabase session, revocable by signing out everywhere; sync can be turned off per chat and "Delete synced copy" removes the server chat.
- Poisoned download: text from the server is data. It enters history as ordinary assistant/user messages only for chats the user turned sync on for, and never triggers a tool call by itself.
- Clock skew: ordering uses `seq` on the server and append order on the desktop, never timestamps.
- Quota: reuse the existing per-user limits; a chat over the message cap stops syncing with a visible notice instead of truncating.

## Build order

1. Migration + server endpoints + integration tests (lease, idempotent upsert, gap rejection, tenant isolation).
2. Core `services/sync/` pure rules (`planUpload`, `applyDownload`, branch conversion) with unit tests and the strip-rule test set.
3. Desktop host, sign-in flow, per-chat switch, status in the chat header.
4. Web badge and lease-aware composer.
5. Real-app test group `sync` against a local server and the fake LLM.

## Open questions for the owner

- Should an opted-in Code/Cowork chat be continuable on web when it used local tools heavily, or read-only there? (Doc assumes continuable.)
- Is plaintext storage on the server acceptable for synced chats, or do you want client-side encryption (which would remove server-side search for them)?
- Sign-in: reuse the web's Supabase project directly, or add a dedicated device-code endpoint on `apps/server`?

## Resync (a chat changed here and in the cloud)

Rewinding or editing a synced chat removes the message the cloud last saw from our history, so `planUpload` reports `needs-resync` and sync stops for that chat (downloads too, so old cloud messages cannot undo the rewind). The chat's cloud menu then offers:

- **Save as a new cloud chat** (`SyncEngine.resync(..., 'new-copy')`): the old cloud chat is untouched; this chat uploads under a new cloud name (`ChatSyncState.syncKey`).
- **Replace the cloud copy** (`'replace'`): deletes the old cloud copy, then uploads again. Only chats started on this computer can be deleted; otherwise the chat stays in `needs-resync`.

Words that came down from the cloud are never uploaded, so a fresh copy holds only what was written on this device. Nothing local changes. IPC: `sync:resync`.

## Real-app test

`pnpm --filter @flexcrew/desktop test:code-workspace --only sync` drives the built app against an in-memory cloud (`scripts/code-workspace/fixtures/fake-cloud.mjs`: sign-in exchange, `/api/sync` with the lease and gap rules). The harness starts it before the app and sets `FLEXCREW_API_URL` / `FLEXCREW_WEB_URL`; nobody is signed in until the group signs in, so other groups see no sync. It checks the browser sign-in round trip, a web chat arriving, a plain chat uploading, a Code chat staying on the device until opted in, words-only uploads, a lease held elsewhere, take-over, an edited chat and "new cloud chat", turning off with delete, and sign-out. It is not a test of the real server.

## Downloads into a chat that is open

A chat a host holds in memory (open, parked, beside, in a window) is written through its host (`appendCloudMessages` in `agentHost.ts`): messages are inserted into the agent's history without splitting a tool call from its results, saved, and shown at once in the open chat. While that chat works the download waits (`busy`) and is asked again next round. Only words written on the web come down: a message with a `clientId` was uploaded from a desktop, and taking it back would undo a rewind or an edit (`SyncEngine.pull`).

## Chats from other computers

A chat another computer saved (origin `desktop`, with a sync key) is created here by `SyncEngine.discover` when this computer does not have it, under the same name it has there, so both computers call it the same thing and keep one cloud chat. A name with characters chats cannot have (a "new cloud copy" key contains `~`) is made safe locally and the cloud key is kept in `ChatSyncState.syncKey` for uploads. What may be created here is `ChatSyncService.mayHold`: the same `syncPolicy`, with the chat counted as opted in (the user turned it on on the other computer); Finance/DataHub and private mode never. A Code or Cowork chat arrives without a project folder; its history is readable and the user picks a folder to continue. A downloaded chat continues from the other computer's last message. Because of that, `SyncEngine.pull` first checks the local copy still contains what was last uploaded, and a rewound chat goes to `needs-resync` instead of taking its old messages back.

## Two computers with the same chat

`packages/core/tests/unit/sync/twoComputers.test.ts` runs two engines against one cloud that enforces the server's lease and tail rules. Turns alternate without duplicates; a held lease makes the other computer wait and then succeed; and when both write before either syncs, both messages reach the cloud once. (This last case used to lose the second computer's message: the gap retry skipped what it had written before the other computer's message. `planUpload` now scans from where this computer stopped.)

## Real-cloud test

`node scripts/test-code-workspace.mjs --only real-cloud` (from `apps/desktop`, after `pnpm build`) drives the built desktop against the real server and web app on local Supabase. It skips itself unless `FLEXCREW_TEST_REAL_API`, `_REAL_WEB`, `_EMAIL`, `_PASSWORD`, `_ANON` and `_HANDOFF` are set. The browser half is done by a person or a browser tool: the group writes the address the app opened to `<handoff>/url.txt` and waits for the `flexcrew://auth/callback?...` link in `<handoff>/callback.txt`. It checks sign-in, a plain chat uploading to the real server with the lease released, a web chat (made through `/api/chats/import`) arriving, and sign-out.

## Hardening (audit)

- Switching accounts on one computer: the first sign-in of a different account resets the sync cursor and sets every local chat to device-only, so one account's cloud ids and chats are never carried to another.
- An unreadable sync state file is kept as `<file>.unreadable-<time>` instead of being overwritten.
- Requests time out after 30 s and count as offline; a 401 signs the app out.
- Sync work for one chat is serialized, and a failure becomes the chat's `error` status.
- `sync:*` calls for a name that is not a stored chat are refused; the "turn on" preview counts only what would upload.

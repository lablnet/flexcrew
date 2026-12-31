# Import chats from ChatGPT and Claude

Bring your conversations from ChatGPT or Claude into FlexCrew. Imported chats appear in the
**Chat** mode with their original titles and dates. You can read them, search them and continue
them with any model.

The export file is read on your computer. Nothing is uploaded, and no model is used during the
import.

## 1. Download your export

**ChatGPT** (see OpenAI's [Exporting your ChatGPT history and data](https://help.openai.com/en/articles/7260999-exporting-your-chatgpt-history-and-data)):

1. In ChatGPT on the web, open **Settings**, then **Data controls**.
2. Under **Export data**, choose **Export**, then **Confirm export**.
3. OpenAI emails a download link. The export can take a while to arrive, and the link expires
   24 hours after it arrives. Business and Enterprise workspaces export through their owner.

**Claude** (see Anthropic's [Export your Claude data](https://support.claude.com/en/articles/9450526-export-your-claude-data)):

1. In Claude on the web or the desktop app, open **Settings**, then **Privacy**.
2. Choose **Export data**.
3. Anthropic emails a download link. It expires 24 hours after it is created. Team and
   Enterprise members can export only if an owner allows it.

## 2. Import it

1. Open **Settings → Chat history**.
2. In **Import from ChatGPT or Claude**, choose **Choose export file…** and pick the `.zip` you
   downloaded. You can also pick the `conversations.json` file from inside it.
3. Check the preview. It shows which app the export is from, how many chats and messages it
   holds, the date range, a few chat titles, and how many were already imported.
4. Choose **Import chats**. When it finishes, **Open the newest chat** takes you there.

Importing the same export again (or a newer export from the same account) adds only the chats
you have not imported yet. Chats you imported before are left as they are, including any title
you gave them.

## What is imported

| | ChatGPT | Claude |
|---|---|---|
| Chat titles and dates | Yes | Yes |
| Your messages and the replies | Yes, the version you last saw | Yes, the newest branch |
| Earlier edits and regenerated answers | No | No |
| Images | Shown as "[Image not included in import]" | Not included in the export |
| Files you attached | No | Pasted text and the text Claude read from documents are kept (up to 20,000 characters each); other files only by name |
| Canvas documents (ChatGPT) and artifacts (Claude) | Yes, as text | Yes, as a titled code block |
| Code runs, web browsing, tool steps, thinking | No | No |
| Citation markers from web answers | Removed | Not applicable |
| Custom instructions, memory, projects | No | No |

Messages over 50,000 characters are shortened, and chats with no visible messages are left out.
Limits are 20,000 chats per import and 5,000 messages per chat (older messages beyond that are
replaced by a short note). Files over 1 GB are refused; extract `conversations.json` from the
zip and import that file instead. A conversations file over 400 MB is refused either way.

### Continuing an imported chat

You can keep talking in an imported chat with any model. FlexCrew treats it like any long chat.
When a conversation no longer fits the model's context, FlexCrew summarises the older messages
to make room, and **the summary replaces those older messages in the saved chat**. A long
imported chat often needs this on its first new message. To keep the full imported transcript,
read or search it without continuing it, and start a new chat for follow-up questions.

### Searching

Imported chats are searched like other chats. A search with accented or non-Latin letters (for
example Urdu, Arabic or Chinese) looks through the most recent messages only, so very old
imported chats may not show up for those searches.

## Privacy and safety

- The export is opened only by the FlexCrew app on your computer, through the system file picker.
- Only the conversation files inside the zip are read (`conversations.json` or the sharded
  `conversations-000.json` files). Images, `chat.html` and account files are not opened.
- The file is read in a separate background thread with its own memory limit, and sizes are
  checked before and while unpacking. A damaged or oversized export fails with a message instead
  of freezing or crashing the app. Saving happens in small batches, so the app stays responsive.
- Imported text is stored as ordinary chat history. It is treated as conversation, never as
  instructions to run anything.

## For developers

- Core: `packages/core/src/services/chatImport/`
  - `archive.ts` reads conversation files from a zip or JSON file, with size caps (in bytes) during decompression.
  - `parseWorker.ts` / `parseClient.ts` run reading and parsing in a worker thread with a heap
    limit; only the reduced conversations come back. Desktop builds the worker as the
    `chatImportWorker` main entry.
  - `chatgpt.ts` walks the `mapping` tree from `current_node`, keeps visible user and assistant
    text plus canvas documents, and strips citation markers. `claude.ts` reads `text` or `content`
    blocks (including artifacts), keeps extracted attachment text, and follows
    `current_leaf_message_uuid` or `parent_message_uuid` branches. Neither vendor publishes a
    schema, so both parse defensively.
  - `parse.ts` detects the source from the data and applies the limits in `limits.ts`.
  - `importer.ts` names each chat `chat-import-<source>-<hash>` (stable, so re-imports skip
    duplicates) with stable message ids, builds the preview and saves chats in batches through
    `SessionStorageProvider.importSession`.
- `SessionStore.importSession` writes messages, title and original dates in one transaction (or
  a temporary file linked into place for the JSON fallback) and never replaces an existing chat.
- Desktop: `main/ipc/chatImportHandlers.ts` routes `chat-import:pick`, `chat-import:confirm` and
  `chat-import:cancel`. The parsed export stays in the host (`main/chatImport/pendingImports.ts`,
  freed after 30 minutes if never confirmed) and the renderer only holds an opaque token. Importing
  waits while an agent task is running. UI: `ChatImportCard` in Settings → Chat history,
  with `useChatImport` and copy in `lib/chatImportView.ts`.
- Tests: `tests/unit/chatImport/` in core, `apps/desktop/tests/chat-import.test.ts`, and the
  Electron smoke test `pnpm --filter @flexcrew/desktop test:chat-import`.

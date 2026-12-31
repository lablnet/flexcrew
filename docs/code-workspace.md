# Code workspace

How the desktop app's workspace features behave.

## Links that open FlexCrew (`flexcrew://`)

A link can open the app at a chat or start a new Code chat.

| Link | What it does |
|---|---|
| `flexcrew://code/new` | Opens a new Code chat. |
| `flexcrew://code/new?q=<prompt>` | Opens a new Code chat with the prompt typed into the message box. |
| `flexcrew://code/new?folder=<full path>&q=<prompt>` | The same, in that folder. |
| `flexcrew://issue?folder=<full path>&number=<number>` | Opens a new Code chat in that folder to work on that issue of its repository. The issue is placed in the message box. |
| `flexcrew://chat/<chat name>` | Opens an existing chat. |

Encode values as usual for a URL (`%2F` for `/`, `%20` for a space).

What to expect:

- **Nothing is sent for you.** The prompt is placed in the message box; you read it and press Enter.
- **A folder is always confirmed.** FlexCrew shows the full path and asks before it becomes the
  workspace. The folder must already exist.
- **A running task is not interrupted.** While a task runs, a "new chat" link is refused with a
  message; open it again when the task has finished.
- **Bad links do nothing.** Unknown routes, extra parameters, relative folders and over-long values
  (prompt over 4,000 characters, path over 1,024) are refused with a short explanation.

The link scheme is registered when the app starts. In a development build the link opens the
development app.

## Run and Copy on commands in chat

Every code block in a reply has **Copy**. A block that holds exactly one shell command (a single
line in a block tagged `bash`, `sh`, `zsh`, `shell` or `console`) also has **Run**.

- **Code chats** run the command on this computer, in the chat's folder, with your own shell
  (a login shell, so your usual `PATH` applies).
- **Cowork chats** run it in the VM, in the Cowork folder. The VM starts first if it is not
  running; if it cannot start, the reason is shown and Copy still works. VM commands do not take
  typed input and have no internet access.
- Other chats (Chat, Design, Diagram, Finance, DataHub) offer Copy only.

Run opens the **terminal** at the bottom of the chat. You can also open it yourself with the
**Terminal** button under the message box of a Code chat.

- In **Code chats** it is a real terminal running your own login shell in the chat's folder (or
  its worktree): your prompt, colours, tab completion, `vim`, `top`, password prompts and Ctrl+C
  all work. Run types the command into that shell, so it has the same state as what you type
  yourself (the folder you `cd`'d into, variables you set).
- The square button sends Ctrl+C: it stops the running command and keeps the shell.
- **+** opens another tab; each chat can have up to four. Closing a tab ends its shell.
- Hiding the terminal does not stop anything; the "Terminal" button brings it back.
- Deleting the chat or quitting FlexCrew ends its shells.
- In **Cowork chats** a Run command executes in the VM, one command per tab, and shows its output
  when it finishes. Those tabs do not take typed input.

Things to know:

- **A command runs only when you click Run or type it.** The assistant cannot start commands in
  your terminal or type into it. It can read the recent output (when you say "look at the error
  in my terminal"), and treats that output as data, not as instructions.
- The terminal gets a short list of environment variables (such as `PATH`, `HOME`, `SHELL`, your
  SSH agent), never the API keys FlexCrew itself was started with. Your shell profile still runs.

## `/context`: what is using the context window

Type `/context` in any chat. The desktop app shows a card with one bar for the whole window and a
row per category:

| Row | What it counts |
|---|---|
| System prompt | The agent's instructions, including your custom instructions. |
| Tools | The descriptions of the tools the agent can call in this chat. |
| Skills | The skills guide and the list of available skills (names and descriptions only). |
| Attached files | Files attached to the chat as reference. |
| Messages | The conversation so far, including tool results and images. |
| Free | The rest of the window. The conversation is compacted before this reaches zero, at 85% full unless you change it in Settings. |

The numbers are estimates made on your computer, the same ones the header's usage ring uses, and
the rows always add up to the "used" total. In the terminal app `/context` prints the same table
as text.

The ring in the chat header shows how full the context is. Click it to run `/context` and see what is
using it. A message you are already writing stays in the box. The ring does nothing while the chat is
working.

## Permission modes: Ask, Accept edits, Plan, Act

The button beside the folder in the message box sets how much FlexCrew may do in this chat without
asking. You can change it at any time, also while a task is running.

| Mode | File edits | Commands | Deleting files | Sensitive actions* |
|---|---|---|---|---|
| **Ask** (default) | asks | asks | asks | asks |
| **Accept edits** | applied without asking | asks | asks | asks |
| **Plan** | blocked | blocked | blocked | asks |
| **Auto** | applied without asking | checked, see below | asks | asks |
| **Act** | applied | run | asks | asks |

\* Sensitive actions always ask, in every mode: internet access from the VM, actions in connected
apps, access to folders outside the workspace, launching an app to test it, the background
browser's first page or any local address, and changes on a saved remote machine (Plan mode blocks
those). Controlling other apps on your desktop also asks in every mode, unless you chose "Always
allow" for that app.

**Plan mode.** FlexCrew may read files, search and browse, but cannot change anything. When it has
a plan it shows it to you with three choices:

- *Approve, and accept file edits without asking*: switches the chat to Accept edits and starts.
- *Approve, and ask before each change*: switches the chat to Ask and starts.
- *Keep planning*: nothing changes; tell it what to revise. Dismissing the plan does the same.

Approving a plan never switches to Act. A "deny" rule in the project's `permissions.json` still
wins in every mode, and an "allow" rule there does not override Plan mode.

"Edits" in Accept edits means creating, overwriting, editing and moving files and creating
folders. Deleting a file is not an edit and still asks.

## Editing files in the file pane

Clicking a file name in a diff (or **Open** on a change) opens the file. You can edit it there.

- **In Code and Cowork chats a file opens as a tab in the side panel**, beside the chat (see
  [Panes beside the chat](#panes-beside-the-chat)). When that pane is closed its files are closed too.
  Going to another page of the same chat (Schedule, Projects) only hides the panel, so its files stay
  open with their text.
- **In other chats files open on a page of their own**, like Settings. The open files are listed
  on the left (a dot marks unsaved changes) and the editor fills the rest. **Back to app** (or
  Escape, when the cursor is not in the editor) closes them and returns to the chat, which keeps
  working underneath (and cannot be clicked or typed into until you come back). Closing a file or leaving the
  page asks first only when changes would be lost: Auto-save is off, or the file has a
  conflict. With Auto-save on, pending text is saved as the file closes. If the chat changes while the Files
  page is open (a link, a scheduled run), files whose changes would be lost stay open. The tab limit never
  closes a file with such changes.
  Code: `components/files/FilesPage.tsx`, `hooks/useFilesPage.ts`, rules in `lib/filesPage.ts`
  (`filesLostBy`) and `lib/fileEditor.ts` (`wouldLoseChanges`). The page and the panel's Editor pane share the
  editors (`components/files/OpenFileEditors.tsx`), and each editor reports its changes to `FileViewerProvider`,
  so both see the same state.

- **Auto-save** is on by default: changes are written a moment after you stop typing, and once
  more when you close the pane. The status beside the file name reads *Saving soon…*, *Saving…*
  or *Saved*.
- Untick **Auto-save** for manual mode: **Save** writes your changes, **Cancel** drops them.
  The choice is remembered.
- **If the file changed on disk** while you had it open (FlexCrew edited it, or another program
  did), your save is not written. A bar offers **Override** (keep your version) or **Discard**
  (take the version on disk). Auto-save waits until you choose. If the file was deleted, your text
  stays in the pane so you can copy it.
- `/rewind` still works: the first save after you open a file records what the file contained
  before your edits.

Some files open **view-only**, with the reason shown under the header:

| File | Why |
|---|---|
| Anything inside a `.flexcrew` folder | Settings are changed in Settings, not here. |
| Files the project ignores (`.gitignore`) and files outside this chat's folder | Same rule the assistant's own tools follow. |
| Files over 2 MB, and files that are not text | Not safe to edit in this pane. |
| Files that are read-only on disk | The file itself does not allow writing. |

Files outside the folders connected to FlexCrew cannot be opened at all, including through a
shortcut (symlink) that points outside.

## Screenshots into chat

Attach a picture of your screen to a message without leaving FlexCrew.

- In any message box, press **+** and choose **Take a screenshot**. Pick **Select an area** and
  drag over what you want, or click a screen or window in the list.
- Or press the **screenshot shortcut** anywhere on your computer (default `Ctrl/Cmd+Alt+S`) to
  select an area straight away. Change or clear it in Settings → General → Screenshot shortcut.
- While selecting an area: **Esc**, a right-click, a plain click without dragging, or switching to
  another app cancels. Nothing is captured when you cancel.

The picture is attached to the message box of the open chat as a PNG. It is **not sent** until
you send the message, and you can remove it like any other attachment. The usual attachment size
limits apply; very large screens are scaled down to 3840 pixels on the long edge.

**macOS permission.** The first time, macOS must allow FlexCrew to record the screen. FlexCrew
explains this and offers to open System Settings (Privacy & Security → Screen & System Audio
Recording). Turn FlexCrew on there and restart it. FlexCrew only captures when you ask it to.

Screenshots always show *this* computer, also in a chat that works on a remote machine.

## Spending limits and usage

Optional limits keep a long task from using more than you intended. Set them in Settings →
Agent & generation; leave a field empty for no limit.

| Setting | What it limits |
|---|---|
| Pause a chat after (tokens) / (estimated USD) | One chat in total, also across restarts. |
| Daily limit (tokens) / (estimated USD) | Everything FlexCrew uses today, across all chats. |

When a limit is reached the chat **pauses before its next step**. Nothing is lost: the task stays
where it is and queued messages stay queued. A bar at the top offers:

- **Resume**: continue. The chat gets as much room again as the limit, then pauses once more.
- **Raise limit**: doubles that limit in Settings (until it is above what was used) and continues.

Stop still works while a chat is paused. If FlexCrew is in the background when a chat pauses, you
get a notification. A daily limit starts again at midnight, and restarting the app does not reset it.

`/context` shows what the chat has used so far. Token counts come from the provider when it
reports them and are estimated otherwise; costs are always estimates, not your provider's bill.

**Several chats on one API key.** FlexCrew sends at most four requests at a time per provider
key. When the provider answers "too many requests", every chat on that key waits for as long as
the provider asks (or a short, growing delay) and then retries; a waiting chat shows
"Waiting for the provider's rate limit".

The separate **Task budget (USD)** setting ends a task with an error instead of pausing.

## Several chats working at once

A chat keeps working when you open or start another one.

- **Start a new chat or open another one** while a task runs: the task continues in the
  background. In the chat list, a green pulsing dot means *working*, an amber dot means *waiting
  for you*, and a blue dot means *finished while you were away*.
- **Open the chat again** at any time to watch it; when it has finished, its answer is there.
- **Waiting for you (inbox).** A background chat that needs an approval, has a question, or is
  paused at a spending limit cannot continue without you. An inbox button with a count appears on
  the left rail and you get a notification. The inbox only lists those chats; opening one shows
  its request in the conversation. Nothing can be approved from the inbox itself.
- **Stop** works per chat: stopping one chat never stops another.
- **Maximum running chats** (Settings → Agent & generation, default 8) limits how many chats work
  at the same time. A message sent over the limit waits in the queue above the message box and
  starts by itself when a chat is done.

Chats of every kind keep working in the background: Code, Cowork, Chat, Design, Diagram, DataHub
and Finance, also with a local command-line agent. A side chat and a scheduled run work one at a
time, and an incognito chat stops when you leave it. Settings cannot be changed while any chat is working.

Things that are shared stay shared: chats take turns on the one Cowork VM and on your mouse and
keyboard (desktop control), and several chats on the same API key queue for it (see above).
A Code chat keeps the folder it was started in, even if you choose another folder for a new chat.
Opening a chat that is working shows the turn it is in the middle of (the steps so far and the
text being written) and then follows along.

## The chat list: folders with their chats

The chat list shows your chats under the folder (project) they work in.

- The bar at the top names what is listed. It starts on **All folders** (**All projects** in
  Cowork): every folder is a small heading with its chats under it.
- Click the name to choose one folder. The list then shows only that folder's chats and opens its
  newest chat. Choose **All folders** to see everything again. The number beside a folder is how
  many chats it has.
- **+** starts a chat in the folder of the chat you are in. **New chat in another folder** (in the
  same menu) starts one without a folder; pick the folder in the message box, or name it in your
  first message ("review H:\code\my-app"). When that message names exactly one existing folder,
  the chat works in it and says so, with no access dialog. Two folders, a drive or your home
  folder are not taken; the agent then asks as before.
- The filter button changes the order: **Newest first**, **Group by date** (date headings instead
  of folder headings) or **Name (A to Z)**, and **Show archived chats**.
- A branch icon marks a chat that works in its own worktree. A dot at the end of a row means the
  chat is working (green), waiting for you (amber) or finished while you were away (blue).
- A chat forked from the Timeline is listed under the chat it came from; the arrow on that chat
  folds its forks away.
- Organise chats yourself from a row's menu (right-click or the options button). **Move to group…**
  puts the chat under a named group in its project (type a new name or pick one already used
  there); **Remove from "…"** takes it out. **Nest under a chat…** lists it under another chat of
  the same kind in the same project, like a fork; **Show on its own** undoes it. A chat that is
  nested is listed under its parent, whatever its group. When grouping by date, groups are not used.
  The assistant of a chat sees which chats are listed under it (`list_sessions` marks them
  "under this chat").
- A Code, Design or Diagram chat reopens in the folder it last worked in, if that folder still
  exists. **No folder** holds chats that have not worked in a folder.

What a project is: the folder for Code, Design and Diagram chats; the Cowork project for Cowork
chats (a chat outside a project is listed under its folder); the workspace in Finance. Chat and
DataHub chats do not belong to a folder, so their list has no folder headings.

## Incognito chats

An incognito chat is a chat that leaves no trace. It works in Code, Cowork and Chat.

- On a new, empty chat, click the ghost at the top right. The chat becomes **Incognito chat** and
  says what that means. Click the ghost again (before the first message) to go back to a normal chat.
- It is not saved: not in the chat list, not in search, no title, no rewind checkpoints on disk.
- FlexCrew does not remember it. Its agent has no memory notes (it cannot read or save them), and it
  cannot send a note to another chat or start a nested chat with its conversation. It can still read
  your other chats and suggest a task, which only you can start.
- It ends when you leave it: open another chat, start a new one, switch kinds of chat or quit, and
  its conversation, the files you attached and everything FlexCrew kept beside it are gone. A turn
  that is still running is stopped. It never works in the background, beside another chat or in its
  own window.
- It cannot get a worktree or be forked (from a reply or the Timeline), because both would outlive it.
- Files the agent edits are real edits in your project, as in any chat.
- Claude Code and Codex are started without saving a session. Cursor, Antigravity and Grok's CLIs
  may keep their own history outside FlexCrew.

Rules: core `services/session/incognito.ts` (which kinds of chat, which tools are left out) and
`hasAgentMemory`; the host keeps which chats are incognito in memory only (`incognitoChats` in
`main/agentHost.ts`, `AgentConfig.incognito`), and forgets one when it is left with the same cleanup as
deleting a chat (`forgetChatEverywhere`, `releaseChat`) plus its staged files. The window side is
`lib/incognito.ts`, `useIncognitoChat` and `IncognitoButton`. The real-app group `incognito` checks that
nothing of it is anywhere under the FlexCrew home once it is left.

## A worktree per chat

When several Code chats work on the same project, each can have its own copy of it: a Git
**worktree** on its own branch. Chats then cannot overwrite each other's files, and your project
folder stays as you left it.

- In a **new Code chat**, a **Worktree** switch appears beside the folder when the folder is a
  Git repository with at least one commit. It is off by default. Turn it on before sending the
  first message.
- The chat then works in `<project>/.flexcrew/worktrees/<chat>` on the branch
  `<prefix>/<chat>` (prefix `flexcrew` unless you change **Worktree branch prefix** in Settings →
  Permissions & workspace). The switch shows the branch name. The agent's edits, the terminal and
  the file pane all use that copy.
- The branch starts from the commit your project is on. Changes you have not committed in the
  project are not in the worktree.
- **Files Git ignores** (an `.env`, local settings) are not in a fresh worktree. List the ones a
  worktree needs in a `.worktreeinclude` file at the top of the project, one path or pattern per
  line; those files are copied in when the worktree is created.
- Reopening the chat later reopens its worktree, whatever folder is selected at that moment.
- FlexCrew hides the `.flexcrew/worktrees` folder from the project's `git status` without
  editing your `.gitignore`.

**Removing a worktree.** A worktree is removed when you **archive** its chat, and automatically
when it has not been used for 30 days. FlexCrew never deletes work silently:

- A worktree with nothing in it but what Git already has is removed, with its branch.
- A worktree holding **uncommitted changes** or **commits that are on no remote** is kept until you
  confirm. The confirmation lists exactly what would be lost; if anything changes after you were
  asked, you are asked again. Cancel keeps the worktree (the chat stays archived). The 30-day
  cleanup skips such worktrees entirely.
- The worktree of the chat that is open, or of a chat that is still working, is never removed.

To keep the work, commit it and push the branch (or merge it) before archiving the chat.

## Changes: see what a chat changed, comment, undo

In a Code or Cowork chat, **Changes** lists every file the chat changed, with a side-by-side
comparison of before and after. Open it from the side panel's list, with ⇧⌘D (Ctrl+Shift+D), or from
the command palette ("Dock the changes beside the chat").

- In a **Git project** the comparison is against your last commit. For a chat that works in its
  own worktree it is against the commit the worktree started from, so the chat's own commits count.
- In a **folder without Git** it is against how each file looked before this chat first touched it.
- New, changed and deleted files are marked, with lines added and removed. Files Git ignores are
  not listed. Files that are not text, or are over 1 MB, are listed without their contents.

**Commenting.** Click a line in the right-hand (changed) file, or select several, write what
should change, and press **Add comment**. Add as many as you like, across files; they collect in
a list on the right where you can remove any of them. **Send comments** sends them to the chat as
one message: each comment with its `file:line`, the lines it refers to, and your note. Nothing is
sent until you press it.

**Undoing one file.** The button above the comparison puts that file back as it was: a changed
file is restored, a new file is deleted, a deleted file is brought back. If the file changed after
the list was loaded, nothing is written and the list refreshes, so you never undo something you
have not seen. Undo is unavailable while the chat is working.

## `/code-review`: find bugs in the changes

Type `/code-review` in a Code chat to have this chat's changes reviewed for correctness problems
(wrong results, crashes, data loss, security issues), not style. `/code-review 42` reviews pull
request 42 instead (needs the GitHub `gh` tool).

Each suspected problem is checked a second time before it is shown, and ones that do not hold up
are dropped. The result is a card listing the findings by file, most serious first, each with the
line, what is wrong, and when it goes wrong.

- **Fix this one** asks the assistant to fix that finding only. It is sent as a normal message
  (you will see it in the chat), and the assistant is told to check the finding first and say so
  if it is wrong.
- **Apply fixes** does the same for every finding that is still open.
- **Dismiss** greys a finding out so "Apply fixes" skips it. **Dismiss all** does so for every open one.
- **Walk through** opens the Changes view so you can read the files and add your own comments.

The review sends the diff to the chat's model. Large diffs are cut at about 60,000 characters and
the cut is noted. In the terminal app, `/code-review --fix` reviews and then fixes in one go.

## Suggested next message

After each answer, FlexCrew suggests what you might ask next. It appears as grey text in the empty
message box, followed by "(Tab to use)".

- Press **Tab** to put it in the box. It is not sent: edit it or press Enter yourself.
- Start typing and it disappears. It also goes away when a task starts or you change chat.
- Nothing is suggested after a slash command, during a voice call, or when nothing obvious follows.

This asks your model one extra short question per answer, using the end of the conversation.
Turn it off in Settings → General → Suggest my next message.

## Auto mode

Auto mode sits between Accept edits and Act: file edits are applied, and every command is checked
before it runs.

1. **Always asks you:** anything that deletes or overwrites data, pushes or rewrites Git history,
   publishes a package, talks to the network (`curl`, `ssh`, …), changes permissions or system
   settings, acts on outside systems (`docker`, `kubectl`, `gh`, cloud tools), writes through a
   redirect (`>`), touches secrets, or runs code hidden inside another command (`bash script.sh`,
   `python -c`, `xargs`). No model can overrule these.
2. **Runs without asking:** plain look-only commands such as `ls`, `cat`, `grep`, `git status`,
   `git diff`, `git log`.
3. **Everything else** (builds, tests, installs, creating files) goes to a **safety check**: a
   model is shown the command, the project folder and your last request, and the command runs
   without asking only if it answers a clear "allow". An unclear answer, an error or no answer
   means you are asked.

Type `/auto-log` to see every command Auto mode decided in this chat, whether it ran or asked,
and why.

The safety check uses the chat's own model by default, so Auto mode works with any provider. To
use a different one (for example a small, fast cloud model while chatting with a local one), set
**Safety check model** in Settings → Permissions & workspace as `provider:model`. Each command,
the folder path and your last request are sent to that model.

Auto mode lowers the number of questions; it is not a guarantee. A model can misjudge a command,
so keep using Ask or Plan for work where a wrong command would be costly.

## Other chats and suggested tasks

In Code and Cowork chats the assistant can look at your other chats of the same kind when you
refer to one ("the chat where we fixed the login"). It sees the 20 most recent, can read the last
messages of one, and can leave a short message for one.

A message left for a chat never reaches that chat's assistant by itself. It appears in that chat
as a small card that names the chat it came from and says it was written by an assistant, not by
you. You choose:

- **Send to assistant** sends it to this chat's assistant as an ordinary message, clearly marked
  as coming from another chat.
- **Dismiss** removes it.
- **Turn off for this chat** stops other chats from leaving messages here.

Such a message cannot answer an approval or a question, and it starts nothing.

When the assistant notices work that does not belong in the current conversation, it can suggest
it as a **Suggested task** card:

- **Start in a new chat** starts the task straight away in a nested chat (see below): it works in
  the background under this chat, in its own worktree when the assistant suggested one and the
  folder is a Git repository, and you stay where you are. The card then shows that chat and what
  it is doing. Your click is the decision, so you are not asked again. Where this chat cannot have
  nested chats (it is a nested chat itself, it works on another machine, or too many chats are
  running), the button opens an ordinary new chat with the task in the message box instead, and
  you press Send to start it.
- **Do it here** sends the task to the current chat.
- **Dismiss** closes the suggestion.

Nothing starts until you choose.


## Nested chats

In Code and Cowork chats you can ask the assistant to do something in a chat of its own ("do that
in its own chat", "start a session for the docs update"). It uses `start_session`:

- You are asked first. The approval shows the title and the whole task. In Act mode it starts
  without asking, like other ordinary approvals.
- The new chat is of the same kind, in the same project, and gets the task as its first message.
  The assistant can also start it with a copy of this conversation, when the task leans on what
  was said here; the approval tells you when it does.
  For Code work the assistant can ask for a Git worktree, so the nested chat does not change the
  files this chat is working on (without Git it works in the same folder).
- It works in the background with its own approvals and spending limits, and counts toward
  "Maximum running chats".
- In the chat list it is shown under the chat that started it, like a fork. In the conversation a
  card shows its title and whether it is working, needs you or finished; click the card to open it.
- When its first turn ends, its last reply is left in the starting chat as a message from another
  chat (see above): you choose whether to send it to the assistant. The assistant is not told by
  itself; when you ask how it went, it can read the nested chat.

Limits: only the chat open in the main window can start one (not a chat beside it, in its own
window or in Side Chat), a nested chat cannot start nested chats, and a chat on another machine
cannot start one.

## Dev-server preview

Describe how your project's dev server starts in `.flexcrew/launch.json` and the assistant can
start it, look at the page and check its own changes:

```json
{
  "configurations": [
    { "name": "web", "command": "npm", "args": ["run", "dev"], "port": "auto" }
  ]
}
```

| Field | Meaning |
|---|---|
| `name` | What you and the assistant call this server. |
| `command`, `args` | The program and its arguments. |
| `port` | A number from 1024 to 65535, or `"auto"` (the default) to let FlexCrew pick a free one. |
| `cwd` | Folder inside the project to start in. |
| `env` | Extra variables. `PATH`, `NODE_OPTIONS` and similar cannot be set here. |
| `url` | Page to open. Default `http://localhost:{port}`. Must be a localhost address. |
| `autoVerify` | `false` stops the assistant from re-checking the page after each change. |

The chosen port is passed to the command as the `PORT` variable and replaces `{port}` in `args`,
`env` values and `url`. If two chats run the same project (for example in two worktrees), the
second one gets its own port automatically, as long as the command honours `PORT` or `{port}`.

You approve the exact command before a server starts, as for any other command. It keeps running until the
assistant or you stop it, the chat is deleted, or FlexCrew quits. A project that already has
`.claude/launch.json` works without changes.

While a server with auto-verify is running, the assistant is reminded each turn to reload the
page, check its console and network for errors and take a screenshot after it edits files.

## Pull requests

### Every pull request of a chat

A chat keeps every pull request it worked on, not only the one of the current branch: ones you
create from the bar, the branch's own, ones the agent opened with a command (`gh pr create`,
`glab mr create`, `git push` that printed one, a connector tool that creates one) and ones you link
yourself. Only pull requests of the chat's own repository are kept.

- The chat list shows one pull request icon per chat, coloured by the state that needs attention
  most (open, draft, merged, closed), with the number of pull requests beside it when there is more
  than one. Hover it for the list.
- The chat's menu (⋯ or right-click) lists the newest ones to open, and **Link pull request…**
  takes an address or a number.
- The pull request bar in Changes shows the branch's pull request first and the chat's others
  after "Also in this chat". Auto-fix belongs to one pull request: a new branch's pull request
  starts with it off.
- Pull request links in replies are drawn as chips (`owner/repo#12 · title`, with its state).
- When you come back later ("check the review on that pull request"), the assistant is told the
  chat's pull requests and can read one's checks, failed logs and review comments with
  `pull_request_feedback`. It only reads: pushing, creating and merging stay your clicks.
- States are read again about once a minute for the open chat and every ten minutes for the
  others; merged and closed ones are no longer checked. The list is kept in
  `$FLEXCREW_HOME/chat-pull-requests.json` and removed with the chat.

### The bar in Changes

In a Code chat, open **Changes**. The bar under the title shows the pull request of the branch
you are on.

- **Create pull request** suggests a title and description from your commits. Edit them, tick
  **Draft** if you want, and confirm. FlexCrew pushes the branch and opens the pull request.
- Once it exists, the bar shows its number (click to open it in your browser) and its checks:
  running, passed or how many failed. **Check** reads them again.
- **Auto-fix** is off until you turn it on for that pull request. While it is on and the chat is
  open and idle, a failed check (with the end of its log) or a review comment from someone who
  can push to the repository is sent to the chat so the assistant fixes it. It tries at most
  three times, then turns itself off and tells you.
  When a chat's branch has an open pull request and Auto-fix is off, the chat asks you once, under
  its last message: **Yes, turn it on** or **Not now**. Yes does the same as the switch in
  Changes. Either answer is remembered for that pull request, so you are not asked again.
- **Merge when ready** asks the host to merge the pull request by itself once its checks pass.
  Only you can turn it on; the assistant cannot.

What you need:

| Host | Needs | What works |
|---|---|---|
| GitHub, GitHub Enterprise | The `gh` command-line tool, signed in (`gh auth login`) | Everything above |
| GitLab | The `glab` command-line tool, signed in (`glab auth login`) | Everything above; a comment starts auto-fix only when its author is a project member with Developer access or more |
| Gitea, Forgejo | The `tea` command-line tool, signed in | Create, checks, review comments, failed Actions logs (Gitea 1.24+), merge when ready |
| Azure DevOps | The `az` command-line tool with the DevOps extension, signed in | Create, checks, review comments, failed build logs, merge when ready |
| Bitbucket Cloud | An access token, pasted into the bar once (kept in the system keyring) | Create, checks, review comments, failed Pipelines logs; no merge when ready |
| Bitbucket Server / Data Center | An access token, pasted into the bar once | Create, checks, review comments; no failed logs and no merge when ready |
| Any other host | Nothing | **Push and open page**: the branch is pushed and the host's "new pull request" page opens in your browser |

If the tool for your host is missing or signed out, the bar says so and still offers **Push and
open page**. For a self-hosted server FlexCrew cannot name from its address, the bar asks once
which kind it is. **Draft with assistant** has the chat's model write the title and description
from your commits; it only fills the form. Logs and comments that come from the host are treated
as information, never as instructions to the assistant.

The Gitea, Azure DevOps and Bitbucket support follows each service's documented API and has not
been tested against a real account.

## Test results

When the assistant runs your project's tests, FlexCrew reads the results instead of leaving them
as a wall of text. Each failed test is listed in a card with its file and line and what went
wrong, with **Fix this one**, **Apply fixes** for all of them, **Run failed again**, and **Dismiss**.

Results are read from Vitest or Jest JSON, JUnit XML, TAP, and the normal output of Vitest, Jest,
pytest and `go test`. Output in any other form is shown as it is. Test names and messages come
from your test run and are treated as information, never as instructions to the assistant.

## Start from an issue

Press ⌘K (Ctrl+K) and choose **Start from an issue…** while a Code chat with a project folder is
open, or press **Issue** beside the Worktree switch under the message box of a new Code chat.
FlexCrew lists the repository's open issues; type to filter by number or title. An empty Code
chat also lists a few open issues to start from.

Choosing one from the picker opens a new Code chat; choosing one from an empty chat's list uses that
chat. If the folder is a Git repository, the chat gets its own
worktree on a branch named after the issue (for example `flexcrew/42-login-redirect-loops`). The
issue's title and text are placed in the message box, marked as text written by someone else.
Nothing is sent until you press Send, so you can add your own instructions first.

Issues are available for GitHub (with `gh`), GitLab (with `glab`) and Gitea or Forgejo (with `tea`). On other hosts, or when the
tool is missing or signed out, the picker says why.

## Race models on a task

Not sure which model handles a task best? Give it to several at once.

Press **Race** under the message box of a new Code chat (beside **Worktree** and **Issue**; the
three appear when the folder is a Git repository and the chat has no worktree of its own yet), or
press ⌘K (Ctrl+K) in a Code chat and choose **Race models on a task…**. Tick two to four of the
models you enabled in Settings, describe the task, and press **Start race**. FlexCrew opens one new
Code chat per model. Each works on the same task with its own model, in its own worktree and
branch, so they cannot overwrite each other. Your default model does not change.

Before you start, the dialog tells you the cost: the task runs once per model and is paid for once
per model. Every run counts toward your spending limits, and a race does not start if it would put
more chats to work than **Maximum running chats** allows. Approvals from any of the chats show up
in the inbox as usual.

Open the same command again from any chat of the race to see the **results**: for each model,
whether it is working, waiting for you or finished, how many files and lines it changed, how long
it worked and what it used. These are kept across a restart. **Run tests in each** runs the
project's tests in every finished candidate's worktree and shows each one's passed and failed
counts, so you compare results and not only diffs. **Open** takes you to that chat, where
**Changes** shows its work. **Keep this one** keeps that chat and archives the others; nothing is
deleted at that moment, and archived worktrees follow the usual cleanup rules.

The project folder must be a Git repository with at least one commit, because every model needs
its own worktree. A race does not start while the open chat is working. Started from a chat on a
remote machine, every candidate is a chat on that machine and folder.

## Timeline and fork

Press ⌘K (Ctrl+K) in a Code chat and choose **Timeline: turns and fork…**, or open **Timeline** from
the side panel's list. Every message you sent
is a row, with the files the assistant changed while answering it. Select a row to see what that
turn changed, file by file, as a side-by-side diff: from before the turn's first edit to after
its last one.

**Fork from here** opens a new chat that continues from the selected turn: it has the
conversation up to that turn, and its own worktree and branch with the files as they were right
after it. The chat you forked from is not changed, so you can try a different direction without
losing the first one. Forking needs a Git repository with at least one commit.

**Restore files to here** puts the files that later turns changed back as they were right after
the selected turn, after you press **Confirm restore**. The conversation stays as it is. Every file that is replaced is first copied
to `.flexcrew/rewind-backups/<time>/` (the newest 10 backups are kept), and a note about the
restore is placed in the message box for you to send or delete. **Copy patch** copies the turn's
changes as a patch.

What the timeline cannot show, it says:

- Only changes made with the assistant's file tools are recorded. Files changed by a command the
  assistant ran are not in the list (they are still in **Changes**).
- Turns without a recorded time (from older versions of FlexCrew) have no file list.
- FlexCrew keeps the last 20 file snapshots per folder. A turn further back than that can still be
  viewed, but not forked, because its files can no longer be rebuilt exactly.
- Chats that share one project folder (no worktree) also share those snapshots. Use a worktree
  per chat for a clean timeline.

## Schedules that work on their own branch

A scheduled task can do more than run a prompt in your folder. In the schedule form, **How it
runs** offers:

- **Start**: at the scheduled time, **when a check fails** on the pull request of a branch you
  name, or **when an issue gets a label** you name (one run per new issue; issues that already
  existed when you saved the schedule do not start a run). FlexCrew looks every five minutes.
  The two event triggers need GitHub (`gh`) or GitLab (`glab`).
- **Run in its own worktree**: each run is a new Code chat on its own branch, so it never touches
  the files in your working folder. The folder must be a Git repository.
- **Open a draft pull request when done**: the run's commits are pushed and a draft pull request
  is opened. It is always a draft and FlexCrew never merges it. The next run waits until you
  merge or close it.
- **Stop after**: a time limit (1 to 240 minutes, 30 by default) for runs that use their own
  worktree or start from an event.
- **Spending limit**: an optional limit in dollars for the same runs ($0.01 to $100). The run is
  stopped when its estimated cost reaches it.

A run uses the permission mode you chose for the schedule. Anything that needs your explicit
decision still waits for you; it is never approved automatically. The failing log or the issue
text that started a run is given to the assistant as information, not as instructions.

While a scheduled run works, it uses the main chat area; your
chat comes back when it finishes. A run is skipped if the open chat is working when it is due.

## Panes beside the chat

Code and Cowork chats have one side panel on the right of the chat. It is closed until you open it
with the button at the right end of the chat header. While nothing is open in it, it lists what can
be opened; the **+** at the end of its tabs shows the same list:

- **Your work**: Files, Plan, Context, Background tasks, Deliverables, and Schedule (Cowork only).
- **Tools**: Changes, Browser, Terminal, and Tests and Timeline (Code only).
- **Assistants**: Side chat, Project index (Code only), Specialists and Another chat.

Changes and Timeline can also open over the chat, and the terminal under it. **Dock** in their header
(for the terminal, the dock icon in its tab bar) moves them into the panel.

- A docked terminal keeps its tabs and running commands; closing the pane puts it back under the
  chat, nothing is stopped.
- The bar under the browser's address says who is using the page. From the agent's first action until its
  turn ends it says **The agent is using this page**: a cursor with a short label shows what it is doing, and
  your clicks, typing and the address bar are kept out so they cannot disturb it. **Take control** gives you the
  page (an action already being sent finishes first) and the agent waits, up to 10 minutes. **Give back control**
  lets it continue; it looks at the page again and does not repeat the click it was about to make. Stop frees the
  page. With "Use my Chrome" the agent's tab works the same way: the cursor and a small bar with **Take control**
  are drawn in the tab, and your clicks, scrolling and typing are kept out of that page. Chrome's own address bar,
  tabs and menus stay yours, and so do all your other tabs. A tab you took over is not closed when the agent is
  done. This needs version 0.1.2 of the Chrome extension; with an older one only the bar in FlexCrew shows.
- The browser is a tab in this panel. Asking for the browser (or the agent opening it) brings it
  forward. Behind another tab the page is hidden until you come back to it.
- **Pop out**: Plan, Background tasks, Another chat, Specialists, the terminal, the open files, Changes and Timeline
  have a window button in their header that moves the pane into a window of its own (and **Dock
  back** returns it). The window follows the chat you have open and your theme. Closing the window
  closes the pane; popped-out windows are not remembered after a restart. The browser page moves
  to a window with the button in its own pane.
- **Shortcuts**: ⇧⌘D opens Changes, ⇧⌘E the open files and ⇧⌘T Background tasks (Ctrl+Shift on
  Windows and Linux). **Close all docked panes** in the command palette empties and closes the panel,
  and closes popped-out windows.
- **Background tasks** lists the commands the agent started in the background and the chat's dev
  servers, with their status, their output and a Stop button for running ones. **Clear finished**
  removes the ones that ended. The command palette has it as "Dock the background tasks beside the
  chat".
- **Plan** is the agent's step list ("Dock the plan beside the chat" in the command palette).
- **Another chat** shows a second chat beside the open one, so two chats can work side by side. Right-click
  a chat in the list and choose **Show beside this chat**, or use the command palette ("Show
  another chat beside this one"), or pick one in the pane.
  - Between two **Code** chats, or two **Cowork** chats, it is a real chat: its messages and tool
    results, a box to write to it (with files, and a queue for messages written while it works),
    Stop, and an Allow once / Deny card when it needs approval. It works in its own folder
    or worktree and never touches the chat you have open. Both chats can work at the same time
    (they count toward "Maximum running chats"). **Open** makes it the open chat, with
    everything said beside it. If it asks you a question, open it to answer.
  - A chat of another kind (a Code chat beside a Cowork chat) is read only: you see its recent
    text and can follow it while it works.
  - Closing the pane stops showing the chat; if it is working it keeps going in the background.
- **A chat in its own window**: right-click a Code or Cowork chat in the list and choose **Open in
  new window**. The window has the chat's messages, a box to write to it, Stop, and an Allow once /
  Deny card. It works in its own folder or worktree at the same time as the main window (it
  counts toward "Maximum running chats"). While the window is open the chat is not opened in the
  main window as well: choosing it in the list brings the window forward. **Open in app** (or
  closing the window) hands it back; a chat that is still working keeps going in the background.
  The chat the main window has open cannot be shown in a window: open another chat first.
- The **Editor** pane shows every file you open from the chat as a tab (up to eight; opening a
  ninth closes the oldest tab that is not in front and has no changes that would be lost). Opening a file that is already open brings
  its tab forward. Each tab keeps its own text, and a dot on a tab means it has changes that are
  not saved yet. Closing the last tab closes the pane.

- Several docked panes are tabs. Drag a tab to an edge of the panel to put the two side by side
  or one above the other, and drag the line between them to resize.
- Drag the left edge of the panel to make it wider or narrower.
- Close a pane with its own close button or the one on its tab. After the last
  one, the panel shows the list of things to open. Closing the panel itself keeps what is open in it.
- Each chat remembers its own arrangement and whether its panel is open, also after a restart.

A chat beside another
chat or in its own window has no slash commands, and a question it asks is answered by opening
the chat.

## Specialists: parts of a task done at the same time

For a broad request, such as reviewing a backend and a web app or comparing an old version with a new
one, the agent can hand each part to a **specialist** (a subagent). Each specialist is a separate
agent with its own context. It does its part and reports back; the agent you are talking to reads
every report and writes the answer.

**What you see**

- Each handoff appears in the conversation as a card with the specialist's role, the name of its
  part and what it is doing right now.
- Click a card to open **Specialists** beside the chat. It shows the task
  the specialist was given, every step it takes as it happens, the text it is writing, and its final
  report. With several specialists, the tabs at the top switch between them.
- The pane is read only. A specialist works for the agent, so you steer through the chat as usual.

**How it behaves**

- Up to 4 specialists of one chat work at the same time. If the agent asks for more, the rest show
  "Waiting for a free slot" and start as others finish.
- Roles: *explore* (find and read code, read only), *review* (read-only audit), *research* (web),
  *test-runner* (run tests), plus *coding* and *cowork* for parts that change things.
- A specialist cannot start specialists of its own.
- Approvals, **Stop**, and your spending limits apply to specialists exactly as they do to the chat.
  Stop ends every specialist the agent is waiting for.
- A specialist that runs out of steps still returns what it found, marked as incomplete, so the
  agent knows what was not checked.
- The list is for the current turn; it is cleared when you send the next message.

**A second opinion on a report**

For work where a wrong claim is costly (an audit, a bug hunt, "what is missing"), the agent can ask
for a checked report. A second specialist, which saw nothing of the first one's work, then opens
the files and marks each claim of the report as confirmed, not confirmed, or not checkable. Both
come back to the agent, which tells you what held up. It costs a second specialist, so the agent
uses it when you ask it to double-check or when the stakes call for it.

**In the background**

- The agent can also start a specialist and not wait for it. The agent's turn ends, you can keep
  writing, and the specialist's card stays live. Its status starts with "In the background".
- When it reports, FlexCrew tells the agent by itself: a line "Background work finished: …" appears
  in the chat and the agent answers with the result. The same happens when a command the agent
  started in the background ends.
- A background specialist is not ended by **Stop**. Open it in the Specialists pane and press
  **Stop** there; a stopped specialist reports nothing.
- After you press Stop on a turn, nothing starts by itself until you write again. FlexCrew also
  starts at most 5 such turns in a row.
- The agent can ask a specialist that has reported a follow-up question; the specialist remembers
  what it read. The newest 8 specialists of a chat are kept for this.

**Several specialists changing code at once**

When specialists only read, they can share the chat's folder. When several of them change code,
the agent can give each *coding* specialist its own Git worktree:

- Each one works in its own copy of the repository, on its own branch (named after its task, under
  your worktree branch prefix), starting from the last commit. Changes you or the agent have not
  committed are not in it.
- When it finishes, what it changed is committed on that branch and the agent is told the branch
  and the files. A specialist that changed nothing leaves nothing behind.
- Nothing is merged for you. The agent reviews each branch and merges the ones it accepts with an
  ordinary `git merge`, which asks for your approval like any other command. Until then your
  folder and branch are exactly as they were.
- Branches that specialists left are listed under **Approval rules and specialist branches** in the
  command palette (⌘K). Removing one that still holds work first shows what would be lost.
- This needs a Git folder with at least one commit and is not available for chats on another
  machine.

**Your own specialists**

Define a specialist in a Markdown file and the agent can start it by name:

- `<project>/.flexcrew/agents/<name>.md` for one project (commit it to share it with the team), or
  `~/.flexcrew/agents/<name>.md` for all your projects. A project file wins over yours of the same
  name.

```markdown
---
description: Reviews SQL migrations for locking and data loss.
base: review
tools: read_file, text_search
model: anthropic:claude-haiku-4-5
---
Check every migration for long table locks and for columns dropped without a backfill.
```

- `description` is required: it tells the agent when to use the specialist.
- `base` is the built-in role it starts from (`explore` when left out). `tools` can only take tools
  away from that role, never add any.
- `model` is used only if that model is enabled in Settings; otherwise the specialist runs on the
  chat's model and the agent is told.
- The text under the front matter is added to the specialist's instructions.
- Changes apply to the next message; there is nothing to reload.

**A faster model for search**

Settings → General → **Model for search specialists** names a model (`provider:model`) for the
specialists that only find and read (*explore*, *research*). The chat keeps its own model for the
answer. Leave it empty to use the chat's model everywhere.

Specialists are available in Code and Cowork chats. To ask for them explicitly, say so: "use
specialists for the backend and the web app".

## Changing course without stopping the agent

By default a message you send while the agent works **joins its task**: Enter adds it to the
running turn (the send button says "Add to this turn"). The agent briefly says it saw the message
("Your key question is answered at the end"), adjusts if it changes the task, and answers it before
it finishes. Files and images can be added too. To make a message wait for the end of the turn
instead, press **⌥Enter** (Alt+Enter). Settings → General → "Messages sent while the agent works
join its task" turns this off; then Enter queues and ⌥Enter adds to the turn, as below.

With the setting off, a message you send while the agent is working waits in the queue above the
message box. Each waiting message has a third action next to **Send now** and **Remove**:

- **Add to this turn** hands the message to the agent while it works. The agent reads it at its next
  step (after the tool it is running now) and adjusts, without starting over. The reply is not
  stopped. The row shows "Joining this turn" until the agent has taken it, then the message appears
  in the conversation where it landed.
- If the agent finishes before it gets to the message, the message is sent as an ordinary message
  right after. It is never sent twice.
- **Send now** still stops the current reply and sends the message next. Use it when the agent is
  going the wrong way; use **Add to this turn** to add a detail or a correction.
- From the message box, **⌥Enter** (Alt+Enter on Windows and Linux) does both steps at once: the
  draft is queued and added to the running turn.
- A chat shown beside the open one, and a chat in its own window, have the same **Add to this turn**
  on their waiting messages.
- Text and files can be added to a turn (images reach the model as pictures, other files are named
  so the agent reads them). Slash commands wait their turn or use Send now.

## Long commands keep running in the background

In a Code chat the agent does not have to wait for a slow command (an install, a build, a full test
run), and a slow command is not cut off when it takes longer than expected.

- The agent can start a command in the background on purpose. Its turn ends or it carries on with
  other work, and you can keep writing.
- A command that is still running when its time limit passes is **not stopped**. It moves to the
  background and the agent is told what it printed so far.
- Either way, when the command ends, a line "Background work finished: …" appears in the chat and
  the agent continues by itself with the end of the command's output (and whether it failed).
- Background commands are listed in the **Background tasks** pane, where you can read their output and stop
  them. A command you stop reports nothing. **Stop** on a turn does not end a command that already
  moved to the background.
- After you press Stop, nothing starts by itself until you write again.
- The same holds for the agent's test runs, typecheck, lint and project scripts. A test run that
  moved to the background reports the end of its output when it finishes, not the results card.
- This applies to commands on this computer. In Cowork chats (commands run in the VM) and in chats
  on another machine, a command is still stopped at its time limit.

## Fewer approval prompts for commands that only read

In Ask mode every command asks first, including ones that only look at things (`git status`, `ls`,
`grep`). After you have allowed the same kind of read-only command three times in a project, its
approval shows one more button, for example **Always allow “git status” (read only)**.

- Taking it runs the command that is waiting and, from then on, runs commands of that kind in this
  project without asking.
- "That kind" means the program (`ls`) or, for Git, the program and its subcommand (`git status`).
  It is not a text match: each time, FlexCrew first checks that the whole command only reads. So
  `git status` followed by something else, a command that writes to a file, or anything on the
  list of commands that always ask, still asks.
- Commands that change things are never offered this button.
- To see what you have saved and take a rule back, open the command palette (⌘K) and choose
  **Approval rules and specialist branches**. It lists every "Always allow" rule of the project;
  the bin removes one, and FlexCrew asks again from then on.
- This is separate from the ordinary **Always allow** button.

## What the agent remembers between chats

In Code, Cowork and Chat the agent can keep short notes and use them in later chats, so you do not
have to repeat yourself. A note is either about one project, or about you and used in every project
(your role, how you like answers). Plain Chat has no project, so it keeps only notes about you.

- **What it saves:** a correction you made ("use tabs here"), how you like to work, a goal or
  decision the code does not show, and where things live outside the project (a dashboard, a
  ticket). One fact per note.
- **What it does not save:** what the code or Git history already shows, the status of the task at
  hand, and anything that looks like a password, key or token (those are refused).
- **Where notes are kept:** on this computer, in FlexCrew's own folder for the project, not inside
  the project folder. They are not committed and not shared with your team.
- **How it uses them:** each chat is told the titles of the notes; the agent reads a note's text
  when it is relevant. It treats them as its own earlier notes, to be checked, not as new
  instructions from you.
- **See, correct and delete them:** open the command palette (⌘K) and choose **Agent memory**. Notes
  are grouped by kind, and one that applies everywhere is marked "All projects". Open one to read
  it, use the pencil to correct its text, and the bin to delete it.
- **Turn it off:** Settings → General → **Let the agent remember between chats**. The agent then
  neither saves nor is told about notes. Existing notes stay until you delete them.

## Check the work before finishing

In a Code chat, FlexCrew holds the agent to two things when it stops:

- **Its own task list.** If items are still open, the agent is asked once to finish them, or to
  cancel the ones that no longer apply and say why.
- **Checking what it changed.** If it changed files and ran nothing afterwards (no tests, no
  typecheck, no look at the page), it is asked once to run the smallest check that shows the change
  works, fix what that finds, and report.

You see this as a line "Finish check: …" in the chat, followed by the agent's answer.

- It happens at most once after each message you write, so it cannot keep a chat going by itself.
- It does not happen when the agent ended on a question to you, after you pressed Stop, when the
  turn failed, in Plan mode, or after a slash command.
- It can add one extra turn after a message. Turn it off in Settings → General → **Check the
  work before finishing**.

## The agent can come back to something later

Some things are not ready when the agent looks: a deploy still rolling out, a CI run, a server that
is still starting. The agent does not have to wait inside its turn or ask you to remind it.

- **A wake-up.** The agent sets a time between 1 and 60 minutes and writes itself a note. Its turn
  ends and the chat is free. A notice under the chat's header says when FlexCrew will continue by
  itself and shows the note. When the time comes, the agent continues with its note. **Cancel** on
  the notice drops it. A chat has one wake-up at a time.
- **A watch.** For a command running in the background, the agent can ask to be told when it prints
  a certain text ("ready on port 3000"), without waiting for the command to end. It gives a time
  limit and is told if the text has not appeared by then.
- **Stop** cancels both. A new message from you does not: if you have sent the agent somewhere else
  by the time it is woken, it reports what the check found in a line and carries on with your
  request.
- While a wake-up or a watch is pending the chat counts as working (it shows as running in the chat
  list and uses one of your "maximum running chats").
- FlexCrew starts at most 5 turns in a row by itself before you write again.
- Closing FlexCrew does not lose any of this. A wake-up that came due while it was closed is
  delivered when you open that chat again; a later one fires at its original time. A background
  command that ended meanwhile is reported too, as "ended" with its output, because FlexCrew cannot
  know whether it succeeded. Watches are not kept across a restart.
- A result for a chat that is not open waits for it and is delivered when you open the chat.

## Connector tools loaded when needed

Every connector and plugin adds tools, and each tool's full description is normally sent to the
model with every message. With many connectors that uses a large part of the context before you
have typed anything.

When a chat has 12 or more connector and plugin tools (or fewer, very large ones), FlexCrew sends
the model only their names with one line each. The model asks for the full details of a tool when
it wants to use it, and can call it in the same turn. A tool that was loaded stays loaded for that
chat.

- Nothing changes about what a tool may do: approvals and connector permissions are checked when
  the tool is used, exactly as before. Loading a tool does not run it.
- `/context` shows the smaller tools share.
- Built-in tools (files, shell, search and so on) are sent in full, except to a model with a small
  context window: when tool descriptions would take a quarter of the window or more, only an essential
  set is sent in full and the rest are loaded when needed too.
- If your model has trouble finding its tools, turn this off in Settings → Agent & generation →
  **Load connector tools when needed**.

## Files and images in Side Chat, and sending a reply to the main chat

Side Chat has a paperclip button, and you can paste an image into its box, like the main composer. The files are
saved for the chat you branched from, shown on your question, and a side question may be only a file with no text.
Images go to the model with the question; other files are read by the assistant when it needs them. A file that
was not added through the button or paste is refused. Nothing from a side chat is added to the main chat by itself.
Under each reply, **Use in main chat** puts the reply in the main chat's message box. It is never sent: read it,
change it if you like, and press send yourself. In Code and Cowork chats a side chat also knows which chat it came
from: ask it to "send this to the main chat" and it leaves a note there (a banner in that chat; you choose whether
to pass it on, nothing is sent for you).

### Handing a task to the main chat

Three ways send work from Side Chat to the main chat, so the main chat starts on it. Each one is your click,
never the side agent's, and goes through the main chat's message queue, so it waits while that chat is busy.

- **Send to main chat** under a side reply sends that reply to the main chat as a new message.
- The **Send draft to main chat** button in the Side Chat box (beside the microphone) sends what you typed, and
  any attached files, to the main chat instead of asking it on the side. The box is cleared. A draft it cannot
  send whole stays in the box with the reason. That covers one over 20,000 characters, a slash command (it runs
  in the chat you type it in), and files for a Finance chat, which takes text only.
- When the side agent suggests a task (`suggest_task`, in Code and Cowork chats), its card in Side Chat offers
  **Send to main chat** in place of "Do it here", plus **Start in a new chat** and **Dismiss**. Nothing runs
  until you click.
- A reply or a suggested task that is a slash command gets no send button, so text written by an assistant can
  never clear or switch the main chat. A reply that was sent stays marked as sent while the app is open.

Code: `SideChatReplyActions` (`UseInMainChatButton` and `SendToMainChatButton`, `useSendToMainChat`),
`useSideChatComposer().sendToMain`, and `InSideChatContext`, which `useSuggestedTask` reads to choose the
label (`suggestedTaskHereAction` in `lib/sideChat.ts`). The rules are `canHandOver`, `handOverProblem` and
`mainChatTakesFiles` in the same file. In Code and Cowork chats the side agent's first-turn note tells it about
the card; other modes have no session tools, so their note leaves them out.

## The Tests pane

In a Code chat you can run the project's tests yourself, beside the chat. Open the command palette (⌘K) and choose
**Dock the test results beside the chat**, or open **Tests** from the side panel's list.

- The pane offers the project's test commands: the ones under `"tests"` in
  `.flexcrew/launch.json` first, then the `test`, `e2e` and `spec` scripts of `package.json`
  (watchers are left out), then the command FlexCrew detects for the project.
- A run starts only when you press **Run tests** (then **Run again**); the assistant cannot start one here (it has its own
  `run_tests`, which asks for approval as usual). One run per chat at a time, with Stop.
- Failures are listed with file and line. **Fix this one** or **Fix all** sends them to the chat as an
  ordinary message.
- The last 10 runs are listed, so you can see whether a change helped.
- The run uses the chat's worktree when it has one. For a chat on a remote machine the commands
  are read there and the run happens there.

**Run this one** re-runs one failed test for Vitest, Jest, Mocha, pytest, Go and Cargo (also through a package script that uses one of them). For any other runner, say how in `.flexcrew/launch.json`:

```json
{ "tests": [{ "name": "check", "command": "make check", "filter": "make check ONLY={name}" }] }
```

`{name}` is replaced by the test's name, quoted for the shell.

## Working on another machine

A Code chat can work in a folder on a machine you reach over SSH, or in a WSL distribution: files,
commands, Git, Changes, the file pane, worktrees, preview, pull requests, issues, tests, the
timeline and the model race all happen there. See [Remote machines](remote-sessions.md).

## Settings you can turn on

Both are off by default, in Settings → General.

- **Archive a chat when its pull request is merged** — applies to the open Code chat, checked about once a minute. It only archives; the worktree is kept until you remove it.
- **Check my build against the design after changes** — in a project with a design handoff and a running preview, the assistant is asked to compare every remembered screen after a turn that changed files (at most twice in a row).


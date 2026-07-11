# Code workspace

How the desktop app's workspace features behave. Each section is added as the feature ships; the
build order and what is still planned are in `docs/desktop-parity-plan.md`.

## Links that open FlexCrew (`flexcrew://`)

A link can open the app at a chat or start a new Code chat.

| Link | What it does |
|---|---|
| `flexcrew://code/new` | Opens a new Code chat. |
| `flexcrew://code/new?q=<prompt>` | Opens a new Code chat with the prompt typed into the message box. |
| `flexcrew://code/new?folder=<full path>&q=<prompt>` | The same, in that folder. |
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
line in a block tagged `bash`, `sh` or `zsh`) also has **Run**.

- **Code chats** run the command on this computer, in the chat's folder, with your own shell
  (a login shell, so your usual `PATH` applies).
- **Cowork chats** run it in the VM, in the Cowork folder. The VM starts first if it is not
  running; if it cannot start, the reason is shown and Copy still works. VM commands do not take
  typed input and have no internet access.
- Other chats (Chat, Design, Diagram, Finance, DataHub) offer Copy only.

Run opens the **terminal** at the bottom of the chat:

- Output appears as the command runs. Type in the line at the bottom to answer a prompt from the
  running command, or to run another command when the tab is idle.
- **Stop** (the square) ends the running command and everything it started.
- Each chat has its own terminal with up to four tabs; a second command while one is running
  opens another tab. Hiding the terminal does not stop anything; the "Terminal" button brings it back.
- Deleting the chat or quitting FlexCrew ends its commands.

Things to know:

- **A command runs only when you click Run.** The assistant cannot start commands in your
  terminal or type into it. It can read the recent output (when you say "look at the error in my
  terminal"), and treats that output as data, not as instructions.
- The terminal gets a short list of environment variables (such as `PATH`, `HOME`, `SHELL`, your
  SSH agent), never the API keys FlexCrew itself was started with. Your shell profile still runs.
- This first version uses plain pipes, not a full terminal emulator: full-screen programs
  (`vim`, `top`) and interactive password prompts do not work in it yet.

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
| Free | What is left before the conversation is compacted. |

The numbers are estimates made on your computer, the same ones the header's usage ring uses, and
the rows always add up to the "used" total. In the terminal app `/context` prints the same table
as text.

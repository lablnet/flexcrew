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

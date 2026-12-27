# Plan: agent cursor and clear control in the browser pane

Status: built (2026-12-23) for the in-app browser and for "Use my Chrome". Not done: the checks listed under "Still unverified".

One change from the plan: the bar is always there while a page is open, also when nobody is working ("You are browsing. The agent is not using this page."). A bar that comes and goes would resize the page in the middle of an action, and the agent's screenshot coordinates would no longer match.

## Still unverified

- A physical mouse press or scroll on the layer. The tests send the press to the layer itself.
- How the transparent layer looks over a real page on screen.
- Windows and Linux.
- "Use my Chrome" in Arc, Brave, Edge and Vivaldi, and on a page whose own frame already has the keyboard.

## Goal

1. While the agent uses the browser, the user sees a virtual cursor move to what it clicks, with a short label ("Reading page", "Clicking", "Typing").
2. Control is explicit. While the agent has control, the page ignores the user until they press **Take control**. A stray click never changes who is in control.
3. The control bar is stable. It does not change with every small action.

## What happens today, and why it feels random

| Cause | Where |
|---|---|
| Any mouse press, key or scroll in the page silently pauses the agent. | `datahubBrowserEvents.ts` (`before-mouse-event`, `before-input-event`), `dom/recording.ts` (`recordManualInput`) |
| The bar says "The agent can use this page" whenever a page is open, even when no agent is working. There is no "agent has control" state. | `buildAgentBar` in `lib/browserChrome.ts` |
| Taking over cancels the running action and makes later ones fail. The agent sees errors instead of waiting. | `pause()` in `datahubBrowser.ts`, `check()` in `browserQueue.ts` |
| Stop leaves the browser paused. In Code and Cowork only the bar's button resumes it, so the next message's browser actions fail too. | `interruptAgent` in `agentHost/turns.ts`; DataHub alone resumes before a run |
| Using the address bar, Back or Reload also pauses the agent. | `open()` and `control()` in `datahubBrowser.ts` |
| Coordinate mouse and keyboard actions focus the app window and page. If the user is typing in the composer, their next keys can land in the page and count as a takeover. (Read from the code, not reproduced.) | `window.focus()` in `runCommand`, `wc.focus()` in `executeBrowserInput` |

## Control model

One owner per chat's browser, decided in the main process:

| Owner | When | Page input | Bar |
|---|---|---|---|
| `none` | No turn is using the browser | User browses normally | "You are browsing", no button |
| `agent` | From the turn's first browser action until the turn ends | Blocked | "Agent is using this page" + **Take control** |
| `user` | After Take control, during a turn | User | "You have control. The agent is waiting." + **Give back control** |
| `handoff` | Sign-in or CAPTCHA (exists today) | User | "Finish signing in" + **Continue** |

- Ownership lasts for the **turn**, not one action. This is what stops the flicker.
- **Take control:** a single click or key press already being sent finishes; the next action waits. Template runs are cancelled, as today.
- **Give back:** the waiting action is not replayed, because the page may have changed. The agent gets "the user had control and gave it back" with a fresh snapshot.
- Waiting pauses the run timer (`BrowserRun.suspend` / `resume`) and is limited to 10 minutes, like the sign-in handoff. After that the agent is told the user still has control.
- **Stop or turn end:** owner becomes `none`. The next message works without pressing Resume.
- While the agent has control, the address bar, Back, Reload, tabs and profile are disabled. Stop always works.
- Recording and the template builder are user-owned, as today.

## Cursor and input shield

Use a second, transparent `WebContentsView` stacked directly above the page. It draws the cursor and also receives the user's clicks and scrolling.

Rejected alternatives:

- **Drawing inside the page:** it changes the site's DOM, disappears on navigation, and shows up in the agent's screenshots and in `compare_to_design`.
- **Blocking with `before-mouse-event` alone:** it also blocks the agent's own clicks unless each is recognised, and it does not see scrolling.
- **Drawing in the app's React UI:** the page is a native view and always sits above it.

### Test results

A throwaway script on Electron 39.8.10, macOS:

| Question | Result |
|---|---|
| Does an agent click (CDP) reach the page under the overlay? | Yes. The overlay received nothing. |
| Do agent clicks and typing work without focusing the page or window? | Yes, both |
| Is the overlay in the page's screenshot? | No |
| Does it survive page navigation? | Yes |
| Does `before-mouse-event` + `preventDefault` block agent clicks too? | Yes |
| Does it block scrolling? | No, the wheel event reached the page |

Not tested: a real mouse click landing on the overlay, how the transparency looks on screen, Windows, and Linux. Phase 0 covers these.

### Behaviour

- `click` and `fill` currently act on the element directly and have no coordinates. Add a `locate` DOM operation that scrolls to the element and returns its centre; move the cursor (about 180 ms), then act.
- Coordinate actions already have a point. Reading, scrolling, waiting and navigating keep the cursor in place and change only the label.
- Labels come from a fixed list. They never contain page text or typed values.
- The label fades after the action. The cursor stays until the owner changes.
- Pressing the blocked page shows "Agent is using this page" with a Take control button.
- Use FlexCrew's accent colour and our own cursor shape. Reduced motion: the cursor jumps instead of gliding.
- Out of view (pane closed): no overlay and no added delay.

## Phases

### 0. Finish the technical check

Real click, wheel and keyboard on the overlay; visible transparency; pop-out window; page zoom and phone view. Test Windows and Linux before release. If the overlay fails on a platform, use event filtering there, without the cursor.

### 1. Control model (fixes the main complaint)

- New pure `browserControl.ts`: owner, transitions, what each owner allows. Unit tested.
- `DataHubBrowserState.controller`, plus `take-control` and `give-back` in `BrowserControlSchema`.
- `browserQueue.ts`: claim control on the first action; wait while the user has it.
- `agentHost.ts` `hostEmit`: release on `agent:turn-end`, before the early returns for chats beside the open one or in their own window.
- `turns.ts`: Stop releases instead of leaving a pause.
- Update `web_browser` / `datahub_browser` wording so the agent knows what waiting and giving back mean.

### 2. Overlay

- New `browserOverlay.ts`: creates the view and keeps it above the page through resize, menus over the page, tab changes, pop-out, docking and close.
- Sandboxed page with its own trust scope and one allowed channel (take control), following the `capture` overlay.
- Block unexpected keys while the agent has control. Remove the focus calls once Phase 0 confirms they are not needed.

### 3. Cursor

- New pure `cursorPlan.ts`: action to label, target and duration; page-to-overlay coordinates including zoom.
- `locate` in `dom/actions.ts`; cursor calls in `datahubPage.ts` and `browserInput.ts`.

### 4. Bar and polish

- `buildAgentBar` and `BrowserAgentBar`: one fixed-height bar with the states above. Hide it when nobody is working.
- `isBrowserLocked` follows the owner. The background chip uses the same words.
- Announce owner changes to screen readers, not each action.

### 5. Connected Chrome

Built. The extension draws the cursor, the bar and the shield in the agent's tab (`lib/control.js`, `lib/controlLayer.js`); the desktop decides who has control (`chromeBridge/chromeControl.ts`). Chrome's address bar, tabs and menus cannot be locked, so nothing promises that.

## Tests

- **Unit:** owner transitions, waiting and giving back, timeout, Stop then next message, labels, coordinates, bar states.
- **Real Electron** (`test:datahub-browser`, `test:background-browser`): user input is blocked while the agent works; Take control lets it through; agent clicks still land; screenshots contain no cursor; the overlay stays aligned after resize, tab change and pop-out. The existing check that a click takes over must change to the new rule.
- **Real app:** a new `browser-control` group with a scripted turn: open, click, take control, give back, stop, new message.

## Risks

- **Overlay slips below the page.** Views are re-added when parking, docking and changing tabs. Keep all ordering in one function and test it.
- **User feels locked out.** Take control is always visible in the bar and appears when they press the page.
- **Slower actions.** About 180 ms per visible click or fill; none out of view.

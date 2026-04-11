# AgentBuild — Quick Testing Checklist

Full documentation with every command, flag, and expected result:
**[README.md](./README.md)**

---

## Setup (2 min)

```bash
pnpm install && pnpm build
cp .env.example .env    # set AGENTBUILD_MODEL + API key
pnpm test               # expect 19 pass
pnpm start -- doctor
```

---

## 1. TUI basics

```bash
pnpm start
```

- [ ] Status bar + `┼` divider visible
- [ ] `give me an overview of this codebase`
- [ ] `@README.md summarize in 3 bullets`
- [ ] `Esc` interrupts a long response

---

## 2. Slash commands (smoke test)

```
/help          /context       /status
/files tree 2  /load README.md /detach README.md
/compact       /summary       /btw what is 2+2?
/resume        /permissions   /hooks
/skills        /plugins       /reload-plugins
/plan add a comment to README
/subagent list what is in src/cli/
/rewind list
```

---

## 3. Sessions

```bash
pnpm start -- -n test-session    # chat, exit
pnpm start -- -c                 # continue
pnpm start -- -r test-session    # by name
```

- [ ] `.agentbuild/sessions/test-session.json` exists

---

## 4. CLI scripting

```bash
pnpm start -- -p "list src/cli files"
pnpm start -- -p "2+2" --output-format json
cat package.json | pnpm start -- -p "count dependencies"
pnpm start -- --headless
pnpm start -- auth status
```

---

## 5. Permissions

Create `.agentbuild/permissions.json` (see [README §7](./README.md#7-permission-rules)).

- [ ] `/permissions` shows rules
- [ ] `pnpm test` auto-approved
- [ ] `rm -rf x` denied

---

## 6. Rewind

1. Ask agent to edit a file (approve)
2. `/rewind list` then `/rewind`

- [ ] File + conversation restored

---

## 7. Skills (markdown)

```
/skillify demo
/skills
```

- [ ] `.agentbuild/skills/demo/SKILL.md` created
- [ ] Restart → skill in system prompt

---

## 8. Plugins (runtime)

```bash
pnpm start -- --plugin-dir ./example/plugins/greeting
```

```
/plugins
/greeting:hello Alex
```

Edit `example/plugins/greeting/skills/hello/SKILL.md`, then:

```
/reload-plugins
/greeting:hello Alex
```

- [ ] Works without restart

---

## 9. Agent tools (ask naturally)

```
search for PluginManager in src
git status
run pnpm test
web search langgraph checkpointer
```

---

## 10. Done?

All boxes checked → you've tested the main surface area. Details, troubleshooting, and every flag: **[README.md](./README.md)**.
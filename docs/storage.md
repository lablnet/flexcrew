# Where FlexCrew keeps its data

**Global runtime store** (`~/.flexcrew/`, override with `FLEXCREW_HOME`):

```
~/.flexcrew/projects/<project-slug>/
├── flexcrew.db        # SQLite — sessions, messages, schedules, schedule runs, cowork projects
├── meta.json            # project root + slug mapping
├── sessions/            # Legacy session JSON (backup; migrated into flexcrew.db)
├── designs/             # Design canvas documents (JSON files, one per session)
├── diagrams/            # Diagram workbook documents (JSON files, one per session)
├── langgraph/           # LangGraph checkpoints
├── checkpoints/         # Auto-snapshots before file edits
├── permissions.json     # Allow/deny rules for approvals
├── mcp.json             # User/global MCP overrides
├── tasks/               # Background task logs
├── exports/             # Session exports
├── input_history.json   # Prompt input history
└── llm_debug.json       # LLM debug log
```

**Project-local config** (`<project>/.flexcrew/` — stays in the repo):

```
.flexcrew/
├── skills/              # Project skills — metadata catalog; instructions load on demand
├── plugins/             # Plugin packages
├── hooks/               # pre-tool, post-tool, post-edit scripts
└── mcp.json             # Project MCP servers (merged with global store)
```

## Permission rules

- Configure allow/deny patterns in `~/.flexcrew/projects/<slug>/permissions.json`
- Auto-approve safe commands, block dangerous ones, or prompt as usual
- View rules with `/permissions`

## Migrating legacy JSON to SQLite

If you have existing data from before SQLite storage, run the one-time migration:

```bash
pnpm install   # builds better-sqlite3 native module for your Node version
pnpm --filter @flexcrew/core migrate:sqlite
```

Force re-import (overwrites existing SQLite rows from legacy JSON):

```bash
pnpm --filter @flexcrew/core migrate:sqlite -- --force
```

Migration runs automatically on first app launch when legacy JSON is found. Legacy files are kept as backup.

**Desktop dev:** Electron uses a different Node ABI than the CLI. After `pnpm install` or core changes, rebuild the SQLite native module:

```bash
pnpm --filter @flexcrew/desktop rebuild:electron
```

If you see `__filename is not defined` in the desktop app, run the rebuild above — that means `better-sqlite3` was compiled for the wrong Node version.

## Upgrading from AgentBuild

The CLI is now `flexcrew`, workspace packages use `@flexcrew/*`, and new settings use the `FLEXCREW_` prefix. Existing `AGENTBUILD_` environment variables are accepted as fallbacks; an explicitly set `FLEXCREW_` value wins.

New installations use `~/.flexcrew`, project configuration in `.flexcrew/`, and `flexcrew.db`. If the new location is absent, existing `.agentbuild` directories and `agentbuild.db` databases are reused in place, including SQLite journals. No user data is moved or deleted. Existing `.agentbuild-plugin` manifests and project memory files remain readable. Avoid creating an empty new directory alongside an old installation until you are ready to switch, as the new directory takes precedence.

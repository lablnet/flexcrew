<div align="center">

# FlexCrew

**Your models. Your tools. Your crew.**

An open-source AI coding agent for your desktop and terminal.<br>
Use Claude, GPT, Gemini or a local model, and switch whenever you like.

[![Tests](https://github.com/lablnet/flexcrew/actions/workflows/test.yml/badge.svg)](https://github.com/lablnet/flexcrew/actions/workflows/test.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[Website](https://flexcrew.app/) · [Features](https://flexcrew.app/features/) · [Docs](docs/README.md) · [Contributing](CONTRIBUTING.md)

<img src="apps/marketing/public/assets/features/build/changes.png" alt="A FlexCrew Code chat editing a file, with the change shown in the conversation" width="860">

</div>

## Why FlexCrew

- **Any model.** OpenAI, Anthropic, Google, Ollama, or any OpenAI-compatible server, with your own keys. No FlexCrew account.
- **Many chats at once.** Each can have its own Git worktree. Race several models on one task and keep the best result.
- **You stay in control.** Approvals, a plan mode, spending limits, and rewind for files and conversation.
- **From issue to pull request.** Review changes, run tests, and open pull requests on GitHub, GitLab, Gitea, Azure DevOps or Bitbucket.
- **More than code.** Documents and research, design, diagrams, web data, finance and voice in the same app.
- **Yours to extend.** 100+ built-in skills, MCP servers, plugins, hooks and your own specialists.

## Quick start

You need [Git](https://git-scm.com/), [Node.js 22](https://nodejs.org/) and [pnpm 10](https://pnpm.io/installation). There are no ready-made installers yet, so you build from source:

```bash
git clone https://github.com/lablnet/flexcrew.git
cd flexcrew
pnpm install
pnpm build
```

**Desktop app.** It asks for your model provider on first launch.

```bash
pnpm dev:desktop
```

**Terminal CLI.** Put your model and key in a `.env` file in the `flexcrew` folder:

```env
FLEXCREW_MODEL=anthropic:claude-sonnet-5-6
ANTHROPIC_API_KEY=your-key
```

```bash
pnpm start --project ~/code/my-app
```

For a local model, use `FLEXCREW_MODEL=ollama:<model>` and no key. Other providers and common problems are in the [setup guide](docs/setup.md).

## How it compares

| | FlexCrew | Claude Desktop | ChatGPT Codex | Cursor |
| --- | :---: | :---: | :---: | :---: |
| Open source | ✅ | ❌ | Partly | ❌ |
| Models from several vendors | ✅ | ❌ | Partly | ✅ |
| Fully local models | ✅ | ❌ | Partly | ❌ |
| Race several models on one task | ✅ | ❌ | Partly | ✅ |
| Import ChatGPT and Claude history | ✅ | ❌ | ❌ | ❌ |
| Hosted cloud agents | Partly | ✅ | ✅ | ✅ |
| Its own in-house models | ❌ | ✅ | ✅ | ✅ |

The [full comparison](https://flexcrew.app/compare/) covers more tools and features, with sources. Last checked in December 2026.

## Documentation

| Topic | Guides |
| --- | --- |
| **Start** | [Setup](docs/setup.md) · [Terminal CLI](docs/cli.md) · [Desktop settings](docs/desktop-settings.md) |
| **Code** | [Code workspace](docs/code-workspace.md) · [Code index](docs/code-index.md) · [SSH and WSL](docs/remote-sessions.md) |
| **Other work** | [DataHub](docs/datahub.md) · [Finance](docs/finance.md) · [Diagrams](docs/diagrams.md) · [Voice](docs/voice.md) · [Connected apps](docs/integration.md) |
| **Extend** | [Skills](docs/skills.md) · [Tools and hooks](docs/tool_execution.md) |
| **Safety** | [Guardrails](docs/guardrails.md) · [Private mode](docs/private-mode.md) · [Where data is kept](docs/storage.md) |
| **Internals** | [Architecture](docs/architecture.md) · [Agent lifecycle](docs/agent_lifecycle.md) · [VM execution](docs/vm_execution.md) |

See [all documentation](docs/README.md). A [web version](docs/web-app.md) is in progress.

## Contributing

Bug reports, ideas and pull requests are welcome. Start with the [contributor guide](CONTRIBUTING.md).

## License

[MIT](LICENSE)

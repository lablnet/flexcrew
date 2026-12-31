# Contributing to FlexCrew

Thank you for helping. You don't have to write code: a clear bug report or a better sentence in the docs counts too.

## Report a bug or suggest an idea

[Open an issue](https://github.com/lablnet/flexcrew/issues). For a bug, please include:

- what you did, what you expected and what happened
- your operating system, and whether it was the desktop app or the CLI
- the model provider you used
- the output of `pnpm start doctor`, if it is about setup

Remove API keys and private code from logs and screenshots first.

**Found a security problem?** Please don't open a public issue. Use [Report a vulnerability](https://github.com/lablnet/flexcrew/security/advisories/new) instead.

## Set up the project

You need Git, Node.js 22 and pnpm 10.

```bash
git clone https://github.com/<your-name>/flexcrew.git   # your fork
cd flexcrew
pnpm install
pnpm build
```

| Command | What it does |
| --- | --- |
| `pnpm dev:desktop` | Runs the desktop app. Restart it after changes to the main process |
| `pnpm dev` | Runs the CLI without a build step for the CLI itself |
| `pnpm start` | Runs the built CLI |
| `pnpm build` | Builds everything |

If something fails, see [troubleshooting](docs/setup.md#7-troubleshooting). To run the web version, follow the [web app guide](docs/web-app.md).

## Find your way around

| Folder | What is in it |
| --- | --- |
| `packages/core` | The agent, tools, services and built-in skills. No React or Electron here |
| `packages/client` | React hooks shared by the apps |
| `packages/ui` | Design system for desktop and web |
| `packages/tui` | Terminal interface |
| `apps/desktop` | Electron app |
| `apps/cli` | The `flexcrew` command |
| `apps/web`, `apps/server` | Web version (in progress) |
| `apps/marketing` | The website |
| `native` | Helpers for each operating system |

The [architecture guide](docs/architecture.md) explains how they fit together. [AGENTS.md](AGENTS.md) has the detailed rules for each area; read the part about the code you are changing.

## Make a change

1. For anything large, open an issue first so we can agree on the direction.
2. Create a branch from `main`.
3. Keep the change to one topic.
4. Add or update tests, and update the docs when behavior changes.
5. Run the tests for the part you changed.
6. Open a pull request.

### Code style

- TypeScript with strict types. Local imports end in `.js`.
- Keep React components to markup. Logic goes into hooks, utilities or core services.
- Keep modules small, with one job each. Comments explain why, not what.
- Never commit keys, `.env` files or personal data.

### Tests

Build once with `pnpm build` before you run them.

| You changed | Run |
| --- | --- |
| Core | `pnpm --filter @flexcrew/core test` |
| CLI | `pnpm --filter flexcrew test` |
| Desktop | `pnpm --filter @flexcrew/desktop test` |
| Desktop behavior in the real app | `pnpm --filter @flexcrew/desktop test:code-workspace --only <group>` |
| Web or server | `pnpm --filter @flexcrew/web test`, `pnpm --filter @flexcrew/server test` |
| Website | `pnpm --filter @flexcrew/marketing test` |

`pnpm test` runs all unit tests.

### Pull requests

- Say what changed and why, and link the issue.
- Add a screenshot for changes people can see.
- [Sign your commits](https://docs.github.com/en/authentication/managing-commit-signature-verification/signing-commits). A check on `main` looks for verified signatures.
- Tests and a security scan run on every pull request, and both need to pass.
- Using an AI agent is fine. Read and test what it wrote before you open the pull request: you are its author.

## License

By contributing, you agree that your work is released under the [MIT License](LICENSE).

# FlexCrew marketing

Astro marketing website with static output and shared feature content, styled with Tailwind CSS. Uses the existing FlexCrew logo. The old dependency-free static generator has been retired: Astro is the only builder.

## Develop and build

From the repository root:

```sh
pnpm --filter @flexcrew/marketing dev
pnpm --filter @flexcrew/marketing test
pnpm --filter @flexcrew/marketing build
```

Astro prints the development URL when it starts. Build output is `apps/marketing/dist`, ready for any static host. No runtime server is required for the built site. Google Fonts have system fallbacks.

## Home page pictures

The home page hero and cards use real captures from the desktop app in `public/assets/features/<feature>/` (for example `build/overview.png`, `cowork/overview.png`, `design/overview.png`). Every picture on the site opens in a full-screen viewer when clicked (`src/components/Lightbox.astro`, any `<img data-zoom>`). Edit the home page in `src/pages/index.astro` and shared feature copy in `content/`.

## Styling and the comparison page

- The Astro pages are styled with **Tailwind CSS v4** (`@tailwindcss/vite`, theme tokens in `src/styles/site.css`). The older hand-written CSS (feature guides, privacy page, 404) lives in a lower `legacy` layer in the same file, so a Tailwind class always wins over it. Preflight is deliberately not loaded. Use Tailwind for anything new.
- Shared chrome: `src/components/SiteHeader.astro` and `SiteFooter.astro`. `Verdict.astro` draws the yes / partly / no / unclear icons.
- `/compare/` is generated from `content/compare.mjs`: tools, rows, verdicts and sources. Edit that file to change a cell. FlexCrew's column must match the repository; other columns come from vendor documentation, and a cell we cannot confirm is `unclear`, never a guess. Update `checkedOn` when you re-verify. The home page's comparison teaser reads the same data.
- FlexCrew is open source under the MIT license (`LICENSE` in the repository root). The repository address and the build steps shown on the site live in `content/project.mjs`. No installers are published yet: say so, and do not add download links until they are.
- FlexCrew has no models of its own and none are planned: that row is a plain `no`.

## Release state

The source is public and installers are not, so the homepage (`src/pages/index.astro`) links to GitHub and shows how to build from source. There is no signup form or announced installer date.
The homepage links to the feature directory and highlights the implemented DataHub, Finance, and Diagram Studio workspaces, voice (dictation, calls and Read aloud) and the Desktop Crew companion. The feature directory distinguishes implemented workspaces and the skills foundation from planned native document/presentation authoring, first-party connectors, while the web workspace is marked in progress. VM-backed skill execution remains dependent on the separate native runtime work. DataHub exports, Diagram Studio exports, and isolated execution are documented as current project capabilities.

## Deployment

See `DEPLOYMENT.md`: Cloudflare Pages builds the Astro site and serves `dist`. `public/_headers` makes Pages revalidate HTML and cache hashed `/_astro/*` files for a year.

## Feature directory and detailed guides

The site now includes `/features/` and a directly loadable page for every listed capability at
`/features/<slug>/`. The directory has progressive search, status filters, and category filters.
All cards and detail pages remain readable and navigable without JavaScript. Current project
capabilities and planned directions are labeled separately.

- A feature's `status` is `current`, `building` (in progress) or `planned`; the labels live in `content/status.mjs`.
- Edit the terminal CLI guide in `content/cli.mjs` (check options against `apps/cli/src/main.ts`) and the web workspace in `content/web.mjs` (source of truth: `docs/web-app.md`).
- Edit the feature catalog and general feature copy in `content/features.mjs`.
- Edit the extensive DataHub walkthrough in `content/datahub.mjs`.
- Edit the Diagram Studio guide in `content/diagrams.mjs` and the Finance Workspace guide in `content/finance.mjs`.
- Edit the Voice guide (dictation, voice calls, Read aloud, offline voice) in `content/voice.mjs` and the Desktop Crew guide in `content/crew.mjs`. The user guide lives at `docs/voice.md` in the repository root.
- Edit the Code workspace guides in `content/codeWorkspace.mjs` (terminal, panes, files, preview, remote machines), `content/parallel.mjs` (parallel chats, worktrees, model race, nested chats), `content/review.mjs` (Changes, `/code-review`, tests, pull requests) and `content/specialists.mjs` (specialists and background work). Their source of truth is `docs/code-workspace.md` and `docs/remote-sessions.md`; when a feature there changes, change the guide too.
- Edit the agent skills walkthrough in `content/skills.mjs`. Keep native VM availability explicit. The user guide lives at `docs/skills.md` in the repository root.
- Page structure lives in `src/pages/features/` (`index.astro`, `[slug].astro`) with the search island in `src/components/FeatureDirectory.tsx`; shared header and footer are `SiteHeader.astro` and `SiteFooter.astro`.
- The comparison page reads `content/compare.mjs` (see above).

### Replacing image placeholders

Each detail page has labeled screenshot slots with an exact destination path. Add a real PNG to the
matching location under `public/assets/features/<slug>/<id>.png`. A successfully loaded capture
replaces the SVG placeholder when it scrolls into view; missing images leave the designed placeholder
visible. Placeholder SVGs live in `public/assets/features/placeholders/`; after adding a feature or an
image slot, run `pnpm --filter @flexcrew/marketing placeholders` to write the missing ones (existing
files are never overwritten). Images should ideally be approximately **1600 × 1000** (8:5), with no
private data or credentials.

Pictures of the desktop app can be captured with the app's real-app test harness, for example
`FLEXCREW_TEST_SHOTS=<folder> node scripts/test-code-workspace.mjs --only marketing-captures`, run from
`apps/desktop` (it builds a sample project with chats in every state and the model race).

DataHub has these dedicated slots:

| File | Suggested capture |
| --- | --- |
| `public/assets/features/datahub/overview.png` | Chat, shared browser, and extracted dataset |
| `public/assets/features/datahub/browser-tabs.png` | Browser tabs and resizable panels |
| `public/assets/features/datahub/field-picker.png` | Selected element and its column label |
| `public/assets/features/datahub/linked-records.png` | A source record, its detail page, and joined output |
| `public/assets/features/datahub/verified-preview.png` | Actual rows and the explicit save action |
| `public/assets/features/datahub/login-handoff.png` | A demo sign-in handoff with no real credentials |
| `public/assets/features/datahub/datasets-exports.png` | Records inspector and export actions |

Other pages show their own image filenames beneath each placeholder. Add those files at the displayed
paths (under `public/`), then rebuild and deploy. Native dataset exports in DataHub are documented separately from the
planned document/presentation authoring workflows.

### Verification

```sh
pnpm --filter @flexcrew/marketing test
pnpm --filter @flexcrew/marketing check
pnpm --filter @flexcrew/marketing test:browser
```

`test` validates the content modules (unique slugs, image placeholders, the comparison data, the skills
guide, the GitHub links and that no page promises a download). `check` type-checks the Astro pages.
`test:browser` builds the site and reuses the desktop workspace's Electron installation to check real
navigation, filters, image fallbacks and desktop/mobile overflow; it needs no extra browser package.

## Skills feature coverage

The homepage links to `/features/skills/`, including a getting-started section at
`/features/skills/#getting-started`. It covers the built-in library, @ mentions,
custom workflows, diagnostics, and artifact previews. Do not advertise bundled
VM-backed script execution as ready: completing that runtime is a separate change.
Screenshot slots use public metadata and activity receipts, never private skill bodies.

# FlexCrew marketing

Responsive, dependency-free static marketing website. Uses the existing logo from `assets/logo/logo.png`, copied into this app.

## Develop and build

From the repository root:

```sh
pnpm --filter @flexcrew/marketing dev
pnpm --filter @flexcrew/marketing test
pnpm --filter @flexcrew/marketing build
```

Development serves at http://127.0.0.1:4173 (override with `PORT`). Build output is `apps/marketing/dist`, ready for any static host. No runtime dependencies. Google Fonts have system fallbacks.

## Screenshot slots

The hero is a labeled illustrative preview. Each workspace tab has a 16:10 screenshot slot. Add real captures around 1600 × 1000 to:

- `assets/screenshots/build.png`
- `assets/screenshots/cowork.png`
- `assets/screenshots/code.png`
- `assets/screenshots/design.png`
- `assets/screenshots/diagram.png`

Screenshots appear automatically; missing files retain the designed placeholder. Edit tab content in `app.js`, page copy in `index.html`, and styles in `styles.css`.

Includes mobile navigation, keyboard-accessible workspace tabs (arrows/Home/End), native FAQ disclosures, setup command copying, and reduced-motion support. Product claims are grounded in the repository README; no invented customer metrics or testimonials.

## Coming soon mode

The public `index.html` is currently the FlexCrew coming-soon page. It keeps the brand, tagline, icons, and a responsive preview of current features; there is no signup form or announced release date. The full product landing page is preserved in `old.html` for launch, alongside its existing CSS and JavaScript. It is included in the production build and available at `/old.html`; the coming-soon page stays at `/`.

The coming-soon page links to the feature directory and highlights the implemented DataHub, Finance, and Diagram Studio workspaces. Native document/presentation authoring, first-party connectors, and the hosted web workspace remain explicitly planned directions. DataHub exports, Diagram Studio exports, and isolated execution are documented as current project capabilities.

## Cloudflare Pages deployment and caching

- Root directory: `apps/marketing`
- Build command: `node scripts.mjs build`
- Output directory: `dist`
- Environment: `SKIP_DEPENDENCY_INSTALL=1`, `NODE_VERSION=22`

The build emits content-hashed CSS and JavaScript under `dist/static/` and rewrites the landing pages and generated feature pages to use them. `_headers` tells Pages to revalidate responses, and local development uses `no-store`. This prevents new page markup from accidentally using an older cached stylesheet. Deploy the generated `dist` directory, not the raw app folder. If the previous deployment was already cached, reload once after the new deployment is live.

## Feature directory and detailed guides

The site now includes `/features/` and a directly loadable page for every listed capability at
`/features/<slug>/`. The directory has progressive search, status filters, and category filters.
All cards and detail pages remain readable and navigable without JavaScript. Current project
capabilities and planned directions are labeled separately; the public homepage remains coming soon.

- Edit the feature catalog and general feature copy in `content/features.mjs`.
- Edit the extensive DataHub walkthrough in `content/datahub.mjs`.
- Edit the Diagram Studio guide in `content/diagrams.mjs` and the Finance Workspace guide in `content/finance.mjs`.
- Edit shared page structure in `feature-pages.mjs`, styling in `features.css`, and progressive
  enhancements in `features.js`.
- `scripts.mjs` uses the same page generator for local development and the static production build.
  Restart the local server after changing the content modules or page generator.

### Replacing image placeholders

Each detail page has labeled screenshot slots with an exact destination path. Add a real PNG to the
matching location under `assets/features/`. A successfully loaded capture automatically replaces the
SVG placeholder; missing images leave the designed placeholder visible. Placeholder SVGs are generated
by the page renderer, so you do not need to commit generated placeholder files. Images should ideally
be approximately **1600 × 1000** (8:5), with no private data or credentials.

DataHub has these dedicated slots:

| File | Suggested capture |
| --- | --- |
| `assets/features/datahub/overview.png` | Chat, shared browser, and extracted dataset |
| `assets/features/datahub/browser-tabs.png` | Browser tabs and resizable panels |
| `assets/features/datahub/field-picker.png` | Selected element and its column label |
| `assets/features/datahub/linked-records.png` | A source record, its detail page, and joined output |
| `assets/features/datahub/verified-preview.png` | Actual rows and the explicit save action |
| `assets/features/datahub/login-handoff.png` | A demo sign-in handoff with no real credentials |
| `assets/features/datahub/datasets-exports.png` | Records inspector and export actions |

Other pages show their own image filenames beneath each placeholder. Add those files at the displayed
paths, then rebuild and deploy. Native dataset exports in DataHub are documented separately from the
planned document/presentation authoring workflows.

### Verification

```sh
node --test apps/marketing/tests/features.test.mjs
node apps/marketing/tests/run-browser.mjs
```

Run these from the repository root. The browser smoke test reuses the desktop workspace's Electron
installation; it needs no additional browser package. It checks real navigation, filters, image
fallbacks, and desktop/mobile overflow, then writes screenshots to a temporary directory. The static
checks verify all feature routes, local links, asset hashing, and development-server behavior.

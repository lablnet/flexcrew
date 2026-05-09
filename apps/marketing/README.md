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

Screenshots appear automatically; missing files retain the designed placeholder. Edit tab content in `app.js`, page copy in `index.html`, and styles in `styles.css`.

Includes mobile navigation, keyboard-accessible workspace tabs (arrows/Home/End), native FAQ disclosures, setup command copying, and reduced-motion support. Product claims are grounded in the repository README; no invented customer metrics or testimonials.

## Coming soon mode

The public `index.html` is currently the FlexCrew coming-soon page. It keeps the brand, tagline, icons, and a responsive preview of current features; there is no signup form or announced release date. The full product landing page is preserved in `old.html` for launch, alongside its existing CSS and JavaScript. It is included in the production build and available at `/old.html`; the coming-soon page stays at `/`.

The coming-soon page also presents a separate, explicitly planned roadmap: DataHub, Finance, native Office exports, a bundled VM, diagrams, first-party connectors, and a hosted web workspace. Concept prompts and output formats describe intended capabilities, not currently available features.

## Cloudflare Pages deployment and caching

- Root directory: `apps/marketing`
- Build command: `node scripts.mjs build`
- Output directory: `dist`
- Environment: `SKIP_DEPENDENCY_INSTALL=1`, `NODE_VERSION=22`

The build emits content-hashed CSS and JavaScript under `dist/static/` and rewrites both HTML pages to use them. `_headers` tells Pages to revalidate responses, and local development uses `no-store`. This prevents new page markup from accidentally using an older cached stylesheet. Deploy the generated `dist` directory, not the raw app folder. If the previous deployment was already cached, reload once after the new deployment is live.

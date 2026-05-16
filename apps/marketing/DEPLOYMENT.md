# Cloudflare Pages deployment

The marketing app is a static Astro site with a React search/filter island. Deploy
`dist`, not the old source HTML. No Cloudflare adapter or runtime bindings are needed.

In Workers & Pages, select the existing **Pages** project and configure:

| Setting | Value |
| --- | --- |
| Build system | v3 |
| Framework preset | Astro |
| Root directory | Repository root (leave blank) |
| Output directory | `apps/marketing/dist` |
| `NODE_VERSION` | `22.23.4` (or a newer supported LTS version) |
| `PNPM_VERSION` | `12.16.1` |
| `SKIP_DEPENDENCY_INSTALL` | `1` |

Set those variables for both production and preview environments. Use this build command:

```sh
pnpm install --frozen-lockfile --ignore-scripts --filter @flexcrew/marketing... && pnpm --filter @flexcrew/marketing check && pnpm --filter @flexcrew/marketing build
```

The explicit install skips the monorepo's Electron and SQLite postinstall scripts,
which the static marketing site does not need. Keep dev dependencies installed:
Astro's checker and TypeScript are build dependencies. Do not set `NODE_ENV=production`
for dependency installation.

Commit the marketing source, public assets, package manifest, `pnpm-workspace.yaml`,
and `pnpm-lock.yaml` together. The workspace override pins the stable emnapi ABI used
by the Astro checker. Do not deploy the legacy `scripts.mjs build` output.

If build watch paths are configured, include `apps/marketing/*`, `pnpm-lock.yaml`,
`pnpm-workspace.yaml`, and the root `package.json`.

Attach `flexcrew.dev` under the Pages project's **Custom domains**. If using another
production hostname, update `site` in `astro.config.mjs` so canonicals and the sitemap
point to it. Clear the build cache before the first deployment after this migration.

Astro emits hashed assets under `/_astro/`; `public/_headers` caches those immutably
while HTML revalidates. Remove any zone-level Cache Everything rule that overrides
HTML revalidation. The generated `404.html` makes missing paths return a real 404
instead of Pages' SPA fallback. No wildcard SPA redirect is needed.

After deploying, check `/`, `/features/`, `/features/datahub/`, `/sitemap-index.xml`,
and a nonexistent URL. Test feature search and filters on the preview deployment.

References:
- https://developers.cloudflare.com/pages/framework-guides/deploy-an-astro-site/
- https://developers.cloudflare.com/pages/configuration/build-image/
- https://developers.cloudflare.com/pages/configuration/monorepos/

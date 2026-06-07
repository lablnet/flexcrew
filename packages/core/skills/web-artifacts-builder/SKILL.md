---
name: web-artifacts-builder
description: Build a single offline HTML deliverable with inline CSS and JavaScript. Use for portable interactive demos, widgets, or prototypes; use normal project tooling for multi-file apps.
agents: [coding]
runtime: none
---

# Portable HTML artifacts

1. Establish the intended interaction and viewport. Reuse project tooling when editing an existing application.
2. Produce one `.html` file with inline CSS, bundled JavaScript, and embedded assets. Never use CDN imports, Tailwind CDN, remote fonts, fetch calls, or Babel runtime downloads in an offline deliverable.
3. For React, bundle dependencies with the installed local bundler first, then inline its output. If the required bundler is unavailable, implement the small interaction in plain JavaScript or report the dependency.
4. Read `tasks/artifact_bundling.md` for acceptance checks and `references/iframe_sandbox_rules.md` for isolation requirements.
5. Verify offline behavior, keyboard access, responsive layout, and browser console errors in an available isolated browser.
6. Save the HTML as a final deliverable. The desktop currently offers external opening for HTML; it does not provide an embedded interactive HTML viewer. Never claim an in-app preview was verified unless it actually exists.

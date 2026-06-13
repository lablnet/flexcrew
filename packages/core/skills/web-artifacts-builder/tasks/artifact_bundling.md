# Offline artifact acceptance checks

- Build a single HTML file containing inline CSS, JavaScript, and local assets encoded as data URLs.
- Use installed build tools to bundle React if needed; do not download runtime dependencies.
- Search the resulting file for remote script/style/font references and network requests; remove them.
- Exercise actual interactions and keyboard controls at narrow and wide viewport widths.
- Test with networking disabled and record console failures. An iframe sandbox alone does not disable networking.
- A future embedded viewer must inject a CSP such as `default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; connect-src 'none'; font-src data:` and omit same-origin, popup, and navigation permissions.
- Keep the final `.html` distinct from screenshots and QA intermediates. Current desktop HTML delivery uses external opening.

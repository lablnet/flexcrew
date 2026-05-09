import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { readFile, mkdir, cp, rm, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
const root = fileURLToPath(new URL('.', import.meta.url));
if (process.argv[2] === 'build') {
  const output = path.join(root, 'dist');
  await rm(output, { recursive: true, force: true });
  await mkdir(path.join(output, 'static'), { recursive: true });

  // New content gets a new URL, avoiding stale browser or CDN assets after a release.
  const assetPaths = new Map();
  for (const file of ['styles.css', 'app.js']) {
    const content = await readFile(path.join(root, file));
    const hash = createHash('sha256').update(content).digest('hex').slice(0, 12);
    const extension = path.extname(file);
    const filename = `static/${path.basename(file, extension)}.${hash}${extension}`;
    await writeFile(path.join(output, filename), content);
    assetPaths.set(file, filename);
  }

  for (const file of ['index.html', 'old.html']) {
    let html = await readFile(path.join(root, file), 'utf8');
    for (const [source, target] of assetPaths) {
      html = html.replaceAll(`href="${source}"`, `href="${target}"`)
        .replaceAll(`src="${source}"`, `src="${target}"`);
    }
    await writeFile(path.join(output, file), html);
  }
  for (const file of ['favicon.ico', 'assets', '_headers']) {
    await cp(path.join(root, file), path.join(output, file), { recursive: true });
  }
  console.log('Built marketing site → apps/marketing/dist (versioned CSS and JavaScript)');
} else {
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.ico': 'image/x-icon', '.png': 'image/png', '.svg': 'image/svg+xml' };
  createServer(async (req, res) => {
    try {
      const pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
      const file = path.resolve(root, `.${pathname === '/' ? '/index.html' : pathname}`);
      if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
      const content = await readFile(file);
      res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-store' }).end(content);
    } catch { res.writeHead(404).end('Not found'); }
  }).listen(Number(process.env.PORT || 4173), '127.0.0.1', () => console.log(`Local: http://127.0.0.1:${process.env.PORT || 4173}`));
}

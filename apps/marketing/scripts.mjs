import {createServer} from 'node:http';
import {createHash} from 'node:crypto';
import {readFile,mkdir,cp,rm,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {createFeaturePages} from './feature-pages.mjs';
const root=fileURLToPath(new URL('.',import.meta.url));
const types={'.html':'text/html; charset=utf-8','.css':'text/css','.js':'text/javascript','.ico':'image/x-icon','.png':'image/png','.svg':'image/svg+xml'};

/** Rewrite both root-relative feature assets and existing landing-page asset references. */
export function versionAssets(html,assets) {
  for(const [source,target] of assets) for(const attribute of ['href','src']) html=html.replaceAll(`${attribute}="${source}"`,`${attribute}="${target}"`).replaceAll(`${attribute}="/${source}"`,`${attribute}="/${target}"`);
  return html;
}

/** Produce a dependency-free static site, including every feature route and its image placeholders. */
export async function buildSite(output=path.join(root,'dist')) {
  await rm(output,{recursive:true,force:true});
  await mkdir(path.join(output,'static'),{recursive:true});
  const assets=new Map();
  for(const file of ['styles.css','app.js','features.css','features.js']) {
    const content=await readFile(path.join(root,file));
    const hash=createHash('sha256').update(content).digest('hex').slice(0,12);
    const filename=`static/${path.basename(file,path.extname(file))}.${hash}${path.extname(file)}`;
    await writeFile(path.join(output,filename),content);
    assets.set(file,filename);
  }
  for(const file of ['favicon.ico','assets','_headers']) await cp(path.join(root,file),path.join(output,file),{recursive:true});
  const pages=createFeaturePages();
  for(const file of ['index.html','old.html']) pages.set(file,await readFile(path.join(root,file),'utf8'));
  for(const [file,content] of pages) {
    await mkdir(path.dirname(path.join(output,file)),{recursive:true});
    await writeFile(path.join(output,file),file.endsWith('.html')?versionAssets(content,assets):content);
  }
  return {output,pages,assets};
}

/** Serve source assets and generated feature routes with the same URLs used by static hosting. */
export function createMarketingServer() {
  const pages=createFeaturePages();
  return createServer(async(request,response)=>{
    try {
      const pathname=decodeURIComponent(new URL(request.url,'http://localhost').pathname);
      if(!pathname.endsWith('/') && pages.has(pathname.slice(1)+'/index.html')) {response.writeHead(301,{Location:pathname+'/'}).end();return;}
      const relative=pathname.endsWith('/')?pathname.slice(1)+'index.html':pathname.slice(1);
      const file=path.resolve(root,relative);
      if(path.relative(root,file).startsWith('..') || path.isAbsolute(path.relative(root,file))) {response.writeHead(403).end();return;}
      const content=pages.get(relative) ?? await readFile(file);
      response.writeHead(200,{'Content-Type':types[path.extname(file)] || 'application/octet-stream','Cache-Control':'no-store'}).end(content);
    } catch {response.writeHead(404).end('Not found');}
  });
}
if(process.argv[1] && path.resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  if(process.argv[2]==='build') {await buildSite();console.log('Built marketing site → apps/marketing/dist (feature pages and versioned assets)');}
  else createMarketingServer().listen(Number(process.env.PORT || 4173),'127.0.0.1',()=>console.log(`Local: http://127.0.0.1:${process.env.PORT || 4173}`));
}

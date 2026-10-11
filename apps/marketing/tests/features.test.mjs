import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,rm,access} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import path from 'node:path';
import {features} from '../content/features.mjs';
import {createFeaturePages,escapeHtml} from '../feature-pages.mjs';
import {buildSite,createMarketingServer} from '../scripts.mjs';

test('every current and planned feature has a unique, detailed, directly linked page',()=>{
  const pages=createFeaturePages();
  assert.equal(new Set(features.map(feature=>feature.slug)).size,features.length);
  assert.equal(features.length,26);
  const index=pages.get('features/index.html');
  for(const feature of features) {
    assert.match(feature.slug,/^[a-z0-9-]+$/);
    const page=pages.get(`features/${feature.slug}/index.html`);
    assert(page,feature.slug);
    assert(index.includes(`href="/features/${feature.slug}/"`));
    assert.equal((page.match(/<h1>/g)||[]).length,1);
    assert(page.includes('name="description"'));
    assert(page.includes('id="workflow"'));
    assert(feature.sections.every(section=>section.paragraphs.length));
    for(const section of feature.sections) assert(page.includes(`id="${section.id}"`));
    for(const image of [feature.image,...feature.sections.map(section=>section.image)].filter(Boolean)) assert(pages.has(`assets/features/placeholders/${feature.slug}-${image.id}.svg`));
    if(feature.status==='planned') assert(page.includes('not a feature available to use today'));
  }
  assert(features[0].sections.length>=12);
  assert(features[0].sections.flatMap(section=>section.paragraphs).join(' ').split(/\s+/).length>1500);
  assert(!index.includes('StepWright'));
});
test('text is escaped at the HTML and SVG boundary',()=>{
  assert.equal(escapeHtml('<img onerror="x">&'), '&lt;img onerror=&quot;x&quot;&gt;&amp;');
});
test('static output includes all routes, versioned assets, and valid local links',async()=>{
  const output=await mkdtemp(path.join(tmpdir(),'flexcrew-marketing-build-'));
  try {
    const result=await buildSite(output);
    for(const [file] of result.pages) {
      const content=await readFile(path.join(output,file),'utf8');
      if(!file.endsWith('.html')) continue;
      for(const [,href] of content.matchAll(/(?:href|src)="(\/[^"]*)"/g)) {
        const url=new URL(href,'https://example.test');
        const target=url.pathname.endsWith('/')?url.pathname+'index.html':url.pathname;
        await assert.doesNotReject(access(path.join(output,target.slice(1))),`${file}: ${href}`);
      }
      if(file.startsWith('features/')) {
        assert.match(content,/href="\/static\/styles\.[a-f0-9]{12}\.css"/);
        assert.match(content,/href="\/static\/features\.[a-f0-9]{12}\.css"/);
        assert.match(content,/src="\/static\/features\.[a-f0-9]{12}\.js"/);
      }
    }
    const home=await readFile(path.join(output,'index.html'),'utf8');
    assert(home.includes('href="/features/"'));
    assert(home.includes('href="/features/datahub/"'));
    assert(!home.includes('DataHub is planned'));
  } finally {await rm(output,{recursive:true,force:true});}
});
test('development serves feature pages, canonical redirects, placeholders, and genuine 404s',async()=>{
  const server=createMarketingServer();
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base=`http://127.0.0.1:${server.address().port}`;
  try {
    for(const route of ['/','/features/','/features/datahub/','/features/models/']) assert.equal((await fetch(base+route)).status,200,route);
    const redirect=await fetch(base+'/features/datahub',{redirect:'manual'});
    assert.equal(redirect.status,301);assert.equal(redirect.headers.get('location'),'/features/datahub/');
    const image=await fetch(base+'/assets/features/placeholders/datahub-overview.svg');
    assert.equal(image.status,200);assert.match(image.headers.get('content-type'),/image\/svg/);
    assert.equal((await fetch(base+'/features/not-a-feature/')).status,404);
    // A slot without a capture must 404 so the designed SVG placeholder stays visible.
    assert.equal((await fetch(base+'/assets/features/browser/chrome-tab-group.png')).status,404);
  } finally {server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
});

test('skills guide covers discovery, diagnostics, artifacts, and the separate VM runtime',()=>{
  const skill=features.find(feature=>feature.slug==='skills');
  assert(skill);
  assert.equal(skill.status,'current');
  assert.match(skill.summary,/100\+/);
  const page=createFeaturePages().get('features/skills/index.html');
  for(const anchor of ['getting-started','diagnostics','artifacts','custom-workflows','runtime']) assert(page.includes(`id="${anchor}"`));
  const text=skill.sections.flatMap(section=>section.paragraphs).join(' ');
  assert.match(text,/Supported agents/);
  assert.match(text,/Settings → Skills/);
  assert.match(text,/separate follow-up work/);
  assert.match(text,/do not fall back to your host or Docker/);
  assert.match(text,/Ready means the declared checks passed, not that a script was executed/);
  assert(!skill.sections.some(section=>section.image?.description.includes('example of its instruction file')));
});

test('both homepage sources link to skills and the repository has a discoverable user guide',async()=>{
  for(const source of ['index.html','src/pages/index.astro']) {
    const page=await readFile(new URL(`../${source}`,import.meta.url),'utf8');
    assert(page.includes('href="/features/skills/"'),source);
    assert(page.includes('href="/features/skills/#getting-started"'),source);
  }
  const guide=await readFile(new URL('../../../docs/skills.md',import.meta.url),'utf8');
  assert.match(guide,/completing the bundled native VM runtime is separate follow-up work/);
  for(const [,file] of guide.matchAll(/\]\(([^)#]+\.md)(?:#[^)]*)?\)/g)) {
    await access(new URL(`../../../docs/${file}`,import.meta.url));
  }
  for(const [source,link] of [['../../../README.md','docs/skills.md'],['../../../docs/README.md','skills.md']]) {
    assert((await readFile(new URL(source,import.meta.url),'utf8')).includes(`](${link})`));
  }
});

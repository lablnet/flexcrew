import {test} from 'node:test';
import assert from 'node:assert/strict';
import {access,readFile} from 'node:fs/promises';
import {features} from '../content/features.mjs';
import {categories,tools,sources} from '../content/compare.mjs';
import {featureStatuses} from '../content/status.mjs';
import {repoUrl,buildSteps,runCommands} from '../content/project.mjs';

const read=path=>readFile(new URL(`../${path}`,import.meta.url),'utf8');
const exists=path=>access(new URL(`../${path}`,import.meta.url));

test('every feature has a unique slug, detailed sections and a placeholder for each image slot',async()=>{
  assert.equal(new Set(features.map(feature=>feature.slug)).size,features.length);
  assert(features.length>=27);
  for(const feature of features) {
    assert.match(feature.slug,/^[a-z0-9-]+$/);
    assert(feature.sections.length,feature.slug);
    assert(feature.sections.every(section=>section.paragraphs.length),feature.slug);
    assert(feature.status in featureStatuses,feature.slug);
    // The page shows a designed SVG until a real capture exists, so every slot needs one committed.
    for(const image of [feature.image,...feature.sections.map(section=>section.image)].filter(Boolean)) {
      await exists(`public/assets/features/placeholders/${feature.slug}-${image.id}.svg`);
    }
  }
  assert(features[0].sections.length>=12);
});

test('the guide for every feature is built as its own Astro route',async()=>{
  const page=await read('src/pages/features/[slug].astro');
  assert.match(page,/getStaticPaths/);
  assert.match(page,/featureStatuses\[feature\.status\]\.detail/);
});

test('skills guide covers discovery, diagnostics, artifacts, and the separate VM runtime',()=>{
  const skill=features.find(feature=>feature.slug==='skills');
  assert(skill);
  assert.equal(skill.status,'current');
  assert.match(skill.summary,/100\+/);
  for(const anchor of ['getting-started','diagnostics','artifacts','custom-workflows','runtime']) assert(skill.sections.some(section=>section.id===anchor),anchor);
  const text=skill.sections.flatMap(section=>section.paragraphs).join(' ');
  assert.match(text,/Supported agents/);
  assert.match(text,/Settings → Skills/);
  assert.match(text,/separate follow-up work/);
  assert.match(text,/do not fall back to your host or Docker/);
  assert.match(text,/Ready means the declared checks passed, not that a script was executed/);
  assert(!skill.sections.some(section=>section.image?.description.includes('example of its instruction file')));
});

test('the homepage links to skills and the repository has a discoverable user guide',async()=>{
  const page=await read('src/pages/index.astro');
  assert(page.includes('href="/features/skills/"'));
  assert(page.includes('href="/features/skills/#getting-started"'));
  const guide=await readFile(new URL('../../../docs/skills.md',import.meta.url),'utf8');
  assert.match(guide,/completing the bundled native VM runtime is separate follow-up work/);
  for(const [,file] of guide.matchAll(/\]\(([^)#]+\.md)(?:#[^)]*)?\)/g)) {
    await access(new URL(`../../../docs/${file}`,import.meta.url));
  }
  for(const [source,link] of [['../../../README.md','docs/skills.md'],['../../../docs/README.md','skills.md']]) {
    assert((await readFile(new URL(source,import.meta.url),'utf8')).includes(`](${link})`));
  }
});

test('the comparison data is complete: every row answers for every tool, with a valid verdict',()=>{
  const verdicts=['yes','partial','no','unclear','text'];
  const ids=tools.map(tool=>tool.id);
  assert.equal(ids[0],'flexcrew');
  const rowIds=new Set();
  for(const category of categories) for(const row of category.rows) {
    assert(!rowIds.has(row.id),`duplicate row ${row.id}`);
    rowIds.add(row.id);
    assert.deepEqual(Object.keys(row.cells).sort(),[...ids].sort(),row.id);
    for(const id of ids) assert(verdicts.includes(row.cells[id].v),`${row.id}/${id}`);
  }
  assert(sources.length&&sources.every(source=>/^https:\/\//.test(source.href)));
});

test('the site links to the public repository and does not promise a download',async()=>{
  for(const file of ['src/pages/index.astro','src/pages/compare/index.astro','src/components/SiteHeader.astro','src/components/SiteFooter.astro']) {
    assert.match(await read(file),/href=\{repoUrl\}|\[repoUrl,/,file);
  }
  const home=await read('src/pages/index.astro');
  assert.match(home,/[Rr]eady-made installers are not out yet/);
  assert.doesNotMatch(home,/\/releases|\.dmg|\.exe|\.AppImage/);
  // The site names the license, so the repository must really carry it.
  assert.match(home,/MIT license/);
  assert.match(await readFile(new URL('../../../LICENSE',import.meta.url),'utf8'),/^MIT License/);
  assert.equal(buildSteps[0],`git clone ${repoUrl}.git`);
  // Every pnpm step on the home page must be a real script of the repository.
  const {scripts}=JSON.parse(await readFile(new URL('../../../package.json',import.meta.url),'utf8'));
  for(const step of [...buildSteps,...runCommands.map(run=>run.command)].filter(step=>step.startsWith('pnpm ')&&step!=='pnpm install')) assert(scripts[step.slice(5)],step);
});

test('FlexCrew has no models of its own, and the site does not announce any',async()=>{
  const row=categories.flatMap(category=>category.rows).find(row=>row.id==='own-models');
  assert.equal(row.cells.flexcrew.v,'no');
  for(const file of ['src/pages/index.astro','content/compare.mjs']) {
    assert.doesNotMatch(await read(file),/FlexCrew models|FlexCrew’s own in-house models/,file);
  }
});

test('the CLI has its own guide, is linked from every page, and shows only options that exist',async()=>{
  const guide=features.find(feature=>feature.slug==='terminal');
  assert.equal(guide.title,'Terminal CLI');
  for(const file of ['src/pages/index.astro','src/components/SiteHeader.astro','src/components/SiteFooter.astro']) assert.match(await read(file),/\/features\/terminal\//,file);
  const main=await readFile(new URL('../../cli/src/main.ts',import.meta.url),'utf8');
  const home=await read('src/pages/index.astro');
  const shown=JSON.stringify(guide)+home.slice(home.indexOf('const cliPoints'),home.indexOf('const faqs'));
  const flags=new Set(shown.match(/(?<![\w-])--[a-z][a-z-]+/g));
  assert(flags.size>=8);
  for(const flag of flags) assert(main.includes(flag),flag);
});

test('the web workspace is shown as in progress, not as a released service',()=>{
  const web=features.find(feature=>feature.slug==='web-workspace');
  assert.equal(web.status,'building');
  assert.match(web.intro.join(' '),/not a service you can sign up for yet/);
});

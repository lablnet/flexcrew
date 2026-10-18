import {test} from 'node:test';
import assert from 'node:assert/strict';
import {access,readFile,readdir} from 'node:fs/promises';
import {features} from '../content/features.mjs';
import {categories,tools,sources} from '../content/compare.mjs';

const read=path=>readFile(new URL(`../${path}`,import.meta.url),'utf8');
const exists=path=>access(new URL(`../${path}`,import.meta.url));

test('every feature has a unique slug, detailed sections and a placeholder for each image slot',async()=>{
  assert.equal(new Set(features.map(feature=>feature.slug)).size,features.length);
  assert(features.length>=27);
  for(const feature of features) {
    assert.match(feature.slug,/^[a-z0-9-]+$/);
    assert(feature.sections.length,feature.slug);
    assert(feature.sections.every(section=>section.paragraphs.length),feature.slug);
    assert(['current','planned'].includes(feature.status),feature.slug);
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
  assert.match(page,/Planned direction/);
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
  const verdicts=['yes','partial','no','unclear','soon','text'];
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

test('FlexCrew is closed source, so no page or guide claims otherwise',async()=>{
  const claim=/open[- ]source|MIT licen[sc]ed|open repository|github\.com\/lablnet\/(flexcrew|agentbuild)(?!\/issues)/i;
  const files=['src/pages/index.astro','src/pages/compare/index.astro','src/components/SiteHeader.astro','src/components/SiteFooter.astro','content/compare.mjs'];
  for(const name of await readdir(new URL('../content/',import.meta.url))) files.push(`content/${name}`);
  for(const file of new Set(files)) {
    const text=(await read(file)).replace(/closed source, so there is no open-source row\./,'');
    assert.doesNotMatch(text,claim,file);
  }
});

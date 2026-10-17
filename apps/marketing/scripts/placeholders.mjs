import {existsSync} from 'node:fs';
import {mkdir,writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
import path from 'node:path';
import {features} from '../content/features.mjs';

/**
 * Writes the designed SVG placeholder for every feature image slot that does not have one yet.
 * The feature pages show it until a real capture exists at /assets/features/<slug>/<id>.png.
 * Run `pnpm --filter @flexcrew/marketing placeholders` after adding a feature or an image slot.
 * Existing files are never overwritten.
 */
const output=fileURLToPath(new URL('../public/assets/features/placeholders/',import.meta.url));
const e=value=>String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');

/** Create intentional, labeled SVG placeholders that can later be replaced by real captures. */
function placeholder(feature,image) {
  const title=image.title.length>68?image.title.slice(0,65)+'…':image.title;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 1000" role="img" aria-label="${e(image.description)}"><rect width="1600" height="1000" fill="#e9ecdf"/><path d="M0 250H1600M0 500H1600M0 750H1600M400 0V1000M800 0V1000M1200 0V1000" stroke="#dce1d0"/><rect x="80" y="80" width="1440" height="840" rx="22" fill="#f3f4eb" stroke="#b8c3aa" stroke-dasharray="10 12" stroke-width="2"/><g fill="none" stroke="#748565" stroke-width="3"><rect x="753" y="310" width="94" height="74" rx="10"/><circle cx="778" cy="333" r="7"/><path d="M758 374l25-25 16 17 17-23 26 31"/></g><text x="800" y="460" text-anchor="middle" fill="#516244" font-family="system-ui,sans-serif" font-size="24" letter-spacing="5">PRODUCT IMAGE PLACEHOLDER</text><text x="800" y="530" text-anchor="middle" fill="#293423" font-family="system-ui,sans-serif" font-size="31">${e(title)}</text><text x="800" y="598" text-anchor="middle" fill="#718065" font-family="monospace" font-size="20">assets/features/${feature.slug}/${image.id}.png</text><path d="M746 695h108M800 641v108" stroke="#be7255" stroke-width="2"/></svg>`;
}

await mkdir(output,{recursive:true});
let written=0;
for(const feature of features) {
  for(const image of [feature.image,...feature.sections.map(section=>section.image)].filter(Boolean)) {
    const file=path.join(output,`${feature.slug}-${image.id}.svg`);
    if(existsSync(file)) continue;
    await writeFile(file,placeholder(feature,image));
    written++;
    console.log('wrote',path.relative(process.cwd(),file));
  }
}
console.log(written?`${written} placeholder(s) written.`:'Every image slot already has a placeholder.');

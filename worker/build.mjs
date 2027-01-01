// Only the browser runtime is public. Never serve the project root, APIs or local settings.
import { copyFile, mkdir, rm, lstat, readdir, readFile, writeFile } from 'node:fs/promises';
import { entryPages } from './entry-pages.mjs';
import { coverageKey, sha256 } from './coverage.mjs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../', import.meta.url));
const out = join(root, 'dist');
const files = ['evidence/camera.svg','evidence/panel.css','evidence/panel.js','evidence/index.html','evidence/style.css','evidence/submit.js','evidence/date.js','evidence/catalog.js',
  'robots.txt', 'sitemap.xml', 'index.html', 'graphics.js', 'graphics.css', 'software.js', 'LICENSE',
  'docs/images/fleet.png', 'docs/images/airport-field.png', 'docs/images/airport-from-tower.png',
  'docs/images/airport-apron.png', 'docs/images/airport-gate.png',
  'airport/index.html', 'airport/share.jpg', 'airport/data.js', 'airport/first-view.js', 'airport/paint-worker.js', 'airport/terminal-worker.js', 'airport/sky.js', 'airport/effects.js', 'airport/approach.js', 'airport/coverage.bin', 'airport/field.js', 'airport/kit.js',
  'airport/operations.js', 'airport/solar.js','airport/daylight.js','airport/shades.js', 'airport/carkit.js', 'airport/fleet.js', 'airport/traffic.js', 'airport/departures.js', 'airport/commercial.js', 'airport/flight-board.js', 'airport/flights.js', 'airport/flights.css', 'airport/finder.js', 'airport/finder.css', 'airport/route-data.js', 'airport/live.js', 'airport/glide.js', 'airport/tracking.js', 'airport/surface.js', 'airport/seating.js', 'airport/traffic-sample.json', 'airport/film.js', 'airport/welcome.js', 'airport/terminal-map.js', 'airport/terminal-map.css', 'airport/ui.js', 'airport/ui.css', 'airport/ground-lite.js', 'airport/software-field.js', 'airport/inside/walk.css',
  'airport/combined-movement.mjs','airport/movement.js','airport/replay.js','airport/aus-20261227.bin','airport/board-20261227.bin',
  'airport/film/follow.mp4',
  'plane/index.html', 'plane/aircraft.js', 'plane/exhaust.js', 'plane/gear.js', 'plane/reversers.js', 'plane/at-aus.js',
  'vendor/three-r160/three.module.min.js', 'vendor/three-r160/OrbitControls.js',
  'vendor/three-r160/LICENSE', 'airport/cockpit/cockpit.css'];
for (const dir of ['plane/types','airport/pieces','airport/cars']) {
  for (const name of await readdir(join(root, dir))) {
    if (/^[a-z0-9-]+\.js$/.test(name)) files.push(join(dir, name));
  }
}
for (const shape of ['', '-tall']) for (const name of ['arrive.mp4', 'hero.mp4', 'flight.mp4', 'arrive.jpg', 'hero.jpg', 'stop-east.jpg', 'stop-ramp.jpg', 'stop-inside.jpg', 'stop-field.jpg']) files.push('airport/film/' + name.replace('.', shape + '.'));
files.push('airport/film/outline.json');
await rm(out, { recursive:true, force:true });
for (const file of files) {
  const source = join(root, file), target = join(out, file);
  if (!(await lstat(source)).isFile()) throw Error('Expected a regular asset ' + file);
  await mkdir(dirname(target), { recursive:true });
  await copyFile(source, target);
}
// Keep file: links usable in the source tree and publish direct canonical links.
const home=join(out,'index.html');
await writeFile(home,(await readFile(home,'utf8')).replace('airport/index.html?place=inside','terminal-map/').replace('airport/index.html?place=runways','runways/').replaceAll('href="airport/index.html','href="airport/'));
// Preserve share.jpg for previously shared links and publish a fresh preview URL.
await copyFile(join(out,'airport/share.jpg'),join(out,'airport/open-aus.jpg'));
// Keep markup, styles and scripts in sync while reusing unchanged assets.
const viewer = join(out,'airport/index.html');
let html = await readFile(viewer,'utf8');
// Keep search, routes, the mini-map and aircraft metadata on the initial
// request path. Scenery painters and the outer city can arrive later.
const airport = dirname(viewer);
await copyFile(join(root,'preview/client.mjs'),join(airport,'preview.mjs'));
const digest = s => createHash('sha256').update(s).digest('hex').slice(0,12);
// Include nested module changes in the live script's existing content hash.
for(const [parent,child] of [['preview.mjs','combined-movement.mjs'],['live.js','preview.mjs']]){
  const path=join(airport,parent),source=await readFile(path,'utf8');
  const hash=digest(await readFile(join(airport,child)));
  await writeFile(path,source.replace('./'+child,'./'+child+'?v='+hash));
}
// Keep desktop-only cars and Austin landmarks out of the mobile download.
// A single ordered script also avoids competing with the first flight report.
const full = [...html.matchAll(/<script src="([^"]+)" type="text\/full"><\/script>/g)];
const desktop = (await Promise.all(full.map(([,src])=>readFile(join(airport,src),'utf8')))).join('\n;\n');
await writeFile(join(airport,'desktop.js'),desktop);
for (const [tag] of full) html=html.replace(tag,tag===full[0][0]?
  '<script src="desktop.js?v='+digest(desktop)+'" type="text/full"></script>':'');
const core = [], scenery = [];
for (const [tag,src] of html.matchAll(/<script src="([^"]+)"><\/script>/g)) {
  if (['data.js','../graphics.js','replay.js','live.js','kit.js','solar.js','first-view.js'].includes(src)) continue;
  let code=await readFile(join(airport,src),'utf8');
  if (src==='field.js') {
    const field=JSON.parse(code.slice(code.indexOf('window.AUS.field = ')+19).trim().replace(/;$/,''));
    // Publish just the gate coordinates for the reference picker.
    await writeFile(join(out,'evidence/gates.json'),JSON.stringify(field.gates.map(({ref,p})=>({ref,p}))));
    // Keep every building near a stand and in the minimap bounds. Restore
    // the original arrays in order before building the terrain and roads.
    const extra={};
    for(const k of ['roads','buildings','woods','water','waterways','parking','landuse','fences']) {
      extra[k]=field[k];
      delete field[k];
    }
    field.buildings=extra.buildings.filter(({p:[[x,z]]})=>x>=-2200&&x<=1800&&z>=-2300&&z<=3900);
    field.roads=extra.roads.filter(r=>/^(motorway|trunk|primary)/.test(r.kind));
    code='window.AUS.field='+JSON.stringify(field)+';';
    scenery.push('Object.assign(window.AUS.field,'+JSON.stringify(extra)+');');
  }
  const late=/^pieces\/(markings|runway|south|airside|landside|terminal|vehicles|context|horizon)\.js$/.test(src);
  (late?scenery:core).push(code);
  html=html.replace(tag,'');
}
const layers=scenery.join('\n;\n');
await writeFile(join(airport,'scenery.js'),layers);
const paintSources=[];
for (const file of ['data.js','kit.js','pieces/markings.js','pieces/ground.js']) {
  paintSources.push(file+'?v='+digest(await readFile(join(airport,file))));
}
core.push('window.AUS.paintSources='+JSON.stringify(paintSources)+';');
const version = async file => file+'?v='+digest(await readFile(join(airport,file)));
core.push('window.AUS.approachWorker='+JSON.stringify(await version('approach.js'))+';');
core.push('window.AUS.skyWorker='+JSON.stringify(await version('sky.js'))+';');
const terminalWorker = {
  url: await version('terminal-worker.js'),
  scripts: await Promise.all(['data.js','kit.js','pieces/terminal.js'].map(version))
};
core.push('window.AUS.terminalWorker='+JSON.stringify(terminalWorker)+';');
// Stale coverage must never mask edits to the procedural airfield.
const key = await coverageKey(airport);
const manifest = JSON.parse(await readFile(join(root,'worker/coverage.json'),'utf8'));
const raw = gunzipSync(await readFile(join(airport,'coverage.bin')));
const hash = sha256(raw);
if (key === manifest.key && hash === manifest.hash) {
  const coverage = {url: await version('coverage.bin'), length:raw.length, hash};
  core.push('window.AUS.coverage='+JSON.stringify(coverage)+';');
} else console.warn('Using procedural ground. Refresh with node tools/bake-coverage.mjs');
await writeFile(join(airport,'controls.js'),core.join('\n;\n'));
html=html.replace('<script type="module">','<script src="controls.js"></script>\n<script type="module">')
  .replace('data-worker="','data-scenery="scenery.js?v='+digest(layers)+'" data-worker="');
// The terminal and cockpit views are one script each, fetched the first time someone opens them.
for(const view of ['inside','cockpit']){
  const list=new RegExp('data-'+view+'="([^"]+)"');
  const code=(await Promise.all(html.match(list)[1].split(' ').map(f=>readFile(join(root,'airport',f),'utf8')))).join('\n;\n');
  await writeFile(join(airport,view+'.js'),code);
  html=html.replace(list,'data-'+view+'="'+view+'.js?v='+digest(code)+'"');
}
const assets = [...html.matchAll(/(?:<script src|<link rel="stylesheet" href|data-worker)="([.\w/-]+\.(?:js|css))"/g)];
let versioned = html;
for (const [tag,src] of assets) {
  const contents = await readFile(join(dirname(viewer),src));
  const version = createHash('sha256').update(contents).digest('hex').slice(0,12);
  versioned = versioned.replace(tag,tag.replace(src,src+'?v='+version));
}
await writeFile(viewer,versioned);
for (const [path,page] of entryPages(versioned)) {
  await mkdir(join(out,path),{recursive:true});
  await writeFile(join(out,path,'index.html'),page);
}
console.log('Prepared ' + files.length + ' source assets and viewer bundles');

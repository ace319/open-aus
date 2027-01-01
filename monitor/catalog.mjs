import {readFileSync,writeFileSync} from 'node:fs';
import commercial from '../airport/commercial.js';
globalThis.window={AUS:{commercial}};
for(const f of ['aircraft',...['b737','a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines'].map(t=>'types/'+t)])
  await import('../plane/'+f+'.js');
await import('../airport/live.js');
// The current renderer keeps its type table private. Probe those codes
// until the renderer exports its alias and substitute tables.
const aliases=commercial.aliases??{BCS3:'a223',E75L:'e175',E75S:'e175',E70:'e170'};
const probes=Object.keys(commercial.substitute??{}).concat(
  'A20N BCS1 E90 E95 B77W B788 B78X A359 B752 B753 B762 B763 B764 B77L A332 A333 A330'.split(' '));
const catalog={};
for(const prefix of new Set([...Object.values(window.AUS_PASSENGER_AIRLINES).map(a=>a.icao),'SKW','ENY','JIA','EDV','ASH','QXE','RPA','PDT'])){
  if(!/^[A-Z]{3}$/.test(prefix))continue;
  for(const type of [...Object.keys(aliases),...probes,...Object.keys(window.FLEET).map(x=>x.toUpperCase())]){
    const m=window.AUS.live.model({ident:prefix+'9999',type});
    if(m)catalog[prefix+'-'+type]=(m.substitute||m.type!==(aliases[type]??type.toLowerCase()))?'substitute':m.livery==='house'?'neutral':'exact';
  }
}
const file=new URL('./fleet.json',import.meta.url);
if(process.argv.includes('--check')){
  if(readFileSync(file,'utf8').trim()!==JSON.stringify(catalog))
    throw Error('Fleet changed. Run node monitor/catalog.mjs and review the catalog diff.');
}else writeFileSync(file,JSON.stringify(catalog)+'\n');

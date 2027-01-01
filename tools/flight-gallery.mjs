// Regenerate a local review from one or more visitor runs.
import {readFile,writeFile} from 'node:fs/promises';
import {resolve,relative,sep} from 'node:path';
import {pathToFileURL} from 'node:url';

export async function gallery(dirs){
  const root=resolve(dirs[0]), tours=[];
  for(const dir of dirs){
    const {rows,routes,errors}=JSON.parse(await readFile(resolve(dir,'flights.json'),'utf8'));
    if(errors.length || rows.length!==routes.reduce((n,r)=>n+r.times.length,0)) throw Error('Incomplete flight inspection');
    for(const route of routes){
      const frames=rows.filter(r=>r.leg===route.leg);
      for(const r of frames) for(const key of ['shot','loadedShot']){
        if(r[key]) r[key]=relative(root,resolve(dir,r[key])).split(sep).join('/');
      }
      tours.push({...route,frames});
    }
  }
  const html=`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Open AUS · Flight visitor</title>
<style>
*{box-sizing:border-box}body{background:#0c1923;color:#f4fafc;margin:3vh auto;width:94%;max-width:1280px;font:16px/1.5 system-ui}small,strong{color:#7cdecc}h1{font-size:clamp(24px,3vw,38px);letter-spacing:-.04em;margin:3px 0 15px}
button{font:inherit;color:inherit;background:#1d3243;border:none;padding:9px 14px;border-radius:7px;cursor:pointer;margin:0 5px 6px 0}button[aria-pressed=true]{background:#7cdecc;color:#122830}
main{display:grid;grid-template-columns:minmax(0,3fr) minmax(225px,1fr);gap:20px;margin-top:14px}img{width:100%;aspect-ratio:16/9;border-radius:9px}input{width:100%;accent-color:#7cdecc}aside{max-height:68vh;overflow:auto}aside button{width:100%;display:block;text-align:left;font-size:14px}p{color:#bdd0db}#flag{color:#ffc785}footer{margin:20px 0;font-size:14px;color:#a6bcca} @media(max-width:750px){main{display:block}aside{margin-top:16px;max-height:none}}</style>
<small>OPEN AUS &nbsp; / &nbsp; ROBOT VISITOR</small><h1>Runway to gate and back</h1>
<nav></nav><main><section><a id="full"><img alt="Selected flight inspection frame"></a>
<input type="range" min="0" value="0" aria-label="Inspection frame">
<button id="back">Previous</button><button id="next">Next</button> <strong id="phase"></strong>
<div id="detail"></div><div id="flag"></div></section><aside><strong id="model"></strong><p id="stats"></p><div id="events"></div></aside></main>
<footer>Local Explore simulation · 1280 × 720 · Each step advances at most 0.5 simulated seconds. Images at six-second intervals and phase changes, with extra samples around touchdown, docking and liftoff. Times start at touchdown or the start of bridge retraction. The timeline uses sampled frames. Select the image to inspect it at full size. Obstruction estimates use opaque geometry at 320 × 180. The visitor pauses between samples, so these measurements cannot establish frame rate or smooth playback.</footer>
<script>
const tours=${JSON.stringify(tours).replaceAll('<','\\u003c')};
const el=s=>document.querySelector(s), slider=el('input');
let current;
function button(parent,text,handler){
 const b=document.createElement('button');b.textContent=text;b.onclick=handler;el(parent).append(b);return b;
}
function timestamp(r){
 const dt=r.time-(current.leg==='arrival'?current.contact:0);
 return (Math.abs(dt)<.05?'0.0':dt.toFixed(1))+' s';
}
function show(i){
 slider.value=i;
 const r=current.frames[+slider.value];
 el('img').src=el('#full').href=r.shot;
 el('#phase').textContent=timestamp(r)+' · '+r.phase;
 el('#detail').textContent=Math.round(r.speed*1.944)+' kt · '+r.height.toFixed(1)+' m above ground · '+r.blocked+'% obscured';
 el('#flag').textContent=r.issues.join(' · ');
}
function openTour(t){
 current=t; slider.max=t.frames.length-1;
 [...el('nav').children].forEach((b,i)=>b.setAttribute('aria-pressed',String(tours[i]===t)));
 el('#model').textContent=t.model+' · '+t.ident;
 const worst=t.frames.reduce((a,b)=>a.blocked>b.blocked?a:b);
 el('#stats').textContent=t.frames.length+' frames · '+t.frames.filter(r=>r.issues.length).length+' flagged';
 el('#events').replaceChildren();
 if(t.frames[0].loadedShot) button('#events','Recheck first view · scenery '+t.frames[0].repeatLandscape,()=>{
   show(0);el('img').src=el('#full').href=t.frames[0].loadedShot;
 });
 button('#events','Most obscured · '+worst.blocked+'%',()=>show(t.frames.indexOf(worst)));
 t.frames.forEach((r,i)=>{
  if(!i||i===t.frames.length-1||r.issues.length||t.frames[i-1].phase!==r.phase||Math.abs(r.time-t.contact)<.05)
   button('#events',timestamp(r)+' · '+r.phase+(r.issues.length?' ⚑':''),()=>show(i));
 });
 show(0);
}
slider.oninput=()=>show(slider.value);
el('#next').onclick=()=>show(+slider.value+1);el('#back').onclick=()=>show(+slider.value-1);
tours.forEach(t=>button('nav','Gate '+t.gate+' · '+t.leg,()=>openTour(t)));openTour(tours[0]);
</script></html>`;
  await writeFile(resolve(root,'index.html'),html);
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href) await gallery(process.argv.slice(2));

import {installProbe,visit} from './gate-probe.mjs';
// A repeatable, offline tour of the Barbara Jordan Terminal in Explore mode.
import {server} from './visitor-server.mjs';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import puppeteer from 'puppeteer-core';

const root=resolve('dist'), out=resolve('airport/shots/visitor',new Date().toISOString().replace(/[:.]/g,'-'));
await readFile(resolve(root,'airport/index.html'));
await mkdir(out,{recursive:true});
console.log("Visitor evidence",out);
// Horizontal clearance to the union of the rotunda and fixed walkway boxes.
// Match pieces/bridges.js. This is a model consistency test, not a survey.
function doorClearance({door:{p:[x,z]},R,link,width}){
  const points=[...link,R], w=width/2;
  let gap=Math.max(0,Math.hypot(x-R[0],z-R[1])-1.45);
  for(let i=0;i<link.length;i++){
    const [a,b]=points[i],dx=points[i+1][0]-a,dz=points[i+1][1]-b;
    const length=Math.hypot(dx,dz);
    if(!length) continue;
    const end=length+(i===link.length-1?-1.1:w);
    const along=((x-a)*dx+(z-b)*dz)/length, across=((x-a)*dz-(z-b)*dx)/length;
    gap=Math.min(gap,Math.hypot(Math.max(0,Math.min(0,end)-along,along-Math.max(0,end)),Math.max(0,Math.abs(across)-w)));
  }
  return Math.round(gap*100)/100;
}

const rows=[],errors=[];
let browser;
try{
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+server.address().port;
  const chrome=process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'};
  browser=await puppeteer.launch({...chrome,headless:true,pipe:true,defaultViewport:{width:1280,height:720}});
  const page=await browser.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request',r=>r.url().startsWith(origin+'/')&&!r.url().startsWith(origin+'/api/')?r.continue():r.abort());
  if(!process.argv.includes('--flights')) await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  const path='/airport/?flights=explore&quality=full&traffic=0&welcome=0&arrival=0'+(process.argv.includes('--flights')?'&auto=0':'');
  await page.goto(origin+path,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__ready?.detailAfterMs,{timeout:90000});
  await page.evaluate(()=>document.querySelector('[aria-label="Close the activity feed"]')?.click());
  if(process.argv.includes('--audit')){
    const {audit}=await import('./visitor-audit.mjs');
    await audit({page,out,errors,installProbe,visit,doorClearance});
  }else if(process.argv.includes('--flights')){
    const {followFlights}=await import('./visit-flights.mjs');
    await followFlights({page,out,path,errors});
  }else{
    const data=await page.evaluate(installProbe);
    console.log(out, data.occupied.length,'aircraft',data.plans.length,'bridges',data.pieces);
    for(const layer of ['terminal','vehicles','bridges','ground','markings'])
      if(data.pieces[layer]!=='ok') throw Error('Unavailable layer '+layer);
    const refs=new Set(data.plans.map(p=>p.ref));
    if(refs.size!==36 || data.plans.length!==36 || new Set(data.doors).size!==36 ||
       data.doors.some(ref=>!refs.has(ref)) || !data.occupied.length) throw Error('Incomplete terminal inventory');
    for(const site of data.field.filter(g=>!refs.has(String(g.ref)))){
      const [x,z]=site.p;
      const pose={pos:[x+15,40,z+45],at:[x,5,z],fov:50};
      await page.evaluate(async pose=>{
        const before=window.drawCount;
        __debug.fly(pose,{snap:true});
        await window.afterDraw(before);
      },pose);
      const shot='gate-'+site.ref+'-map.jpg';
      await page.screenshot({path:resolve(out,shot),quality:85});
      rows.push({gate:site.ref,mode:'map',pose,shot,issues:String(site.ref)==='13'?[]:['Listed on map without a bridge plan. Verify gate inventory.']});
    }
    // Inspect the facade before opening aircraft cards so captions cannot carry over.
    for(const facade of [true,false]) for(const plan of data.plans.sort((a,b)=>Number(a.ref)-Number(b.ref))){
      const id='gate-'+plan.ref;
      const occupied=data.occupied.includes(id);
      const gap=doorClearance(plan);
      for(const mode of facade?['bridge']:occupied?['overview']:[]){
        const metrics=await page.evaluate(visit,{plan,mode});
        const issues=[];
        if(mode==='bridge'){
          issues.push(...plan.warnings);
          const {door,R}=plan;
          const depth=(door.p[0]-R[0])*door.out[0]+(door.p[1]-R[1])*door.out[1];
          if(depth>1.45) issues.push('Rotunda center '+depth.toFixed(2)+' m behind door plane. Check for embedded bridge.');
          else if(gap>0.5) issues.push('Door center '+gap+' m outside fixed bridge footprint');
          if(Math.abs(plan.yR-plan.door.y)>0.15) issues.push('Floor height mismatch');
        }
        if(occupied!==plan.docked) issues.push('Bridge occupancy mismatch');
        if(mode!=='bridge' && !metrics.samples) issues.push('No aircraft silhouette');
        if(metrics.blocked>=10) issues.push(metrics.blocked+'% obscured by '+Object.keys(metrics.covered).join(', '));
        if(mode!=='bridge' && (!Number.isFinite(metrics.marginPx) || metrics.marginPx<0)) issues.push('Outside usable frame by '+(-metrics.marginPx)+' px');
        const shot=id+'-'+mode+'.jpg';
        await page.screenshot({path:resolve(out,shot),quality:85});
        const row={gate:plan.ref,mode,shot,issues,gap,...metrics};
        rows.push(row);
        if(issues.length) console.log(shot,issues);
      }
    }
    await writeFile(resolve(out,'tour.json'),JSON.stringify({path,data,errors,rows},null,2));
    await writeFile(resolve(out,'index.html'),report(rows,errors,path));
    console.log(rows.length,'views',rows.filter(r=>r.issues.length).length,'flagged',errors);
  }
  if(errors.length) process.exitCode=1;
}finally{
  await browser?.close();
  server.close();
}

// Standalone review gallery next to the evidence. No remote assets.
function report(rows,errors,path){
  const escape=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
  const count=rows.filter(r=>r.issues.length).length;
  const cards=rows.map(r=>{
    const flagged=r.issues.length>0;
    const finding=flagged?r.issues.join(' · '):'Within checks';
    const metric=r.mode==='bridge'?'Distance to fixed footprint '+r.gap+' m':
      r.mode==='map'?(String(r.gate)==='13'?'Bus boarding · no bridge expected':'Check map reference'):r.blocked+'% obscured · '+r.marginPx+' px framing margin';
    const pose=r.pose, instructions=r.mode==='bridge'||r.mode==='map'?
      path+'&view=custom&pos='+pose.pos.join(',')+'&at='+pose.at.join(',')+'&fov='+pose.fov:
      path+'&pick=gate-'+r.gate;
    return `<article class="${flagged?'flag':'pass'}"><a href="${r.shot}"><img loading="lazy" src="${r.shot}" alt="Gate ${r.gate}, ${r.mode}"></a>
    <section><b>Gate ${r.gate} &nbsp; / &nbsp; ${r.mode}</b><p>${escape(finding)}</p>${escape(metric)}
    <details><summary>Reproduce</summary>${escape(instructions)}</details></section></article>`;
  }).join('');
  return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Open AUS · Terminal visitor</title>
  <style>body{background:#f2f4f4;color:#183244;margin:4%;font:16px/1.45 system-ui}h1{letter-spacing:-.04em;margin:8px 0}header{max-width:78ch}main{display:grid;gap:20px;grid-template-columns:repeat(auto-fill,minmax(min(100%,345px),1fr));margin-top:20px}article{background:white;overflow:hidden;border-radius:12px}img{width:100%;aspect-ratio:16/9}section{padding:16px}p{margin:.5em 0}article p{color:#09745d}.flag p{color:#a13918;font-weight:600}details{margin-top:10px;overflow-wrap:anywhere;font-size:14px}summary,label{cursor:pointer}#filter:checked~main .pass{display:none}input{margin-top:20px}</style>
  <header><b>OPEN AUS &nbsp; / &nbsp; ROBOT VISITOR</b><h1>Barbara Jordan Terminal</h1>
  <p>${rows.length} views · ${count} flagged for review · ${errors.length} page errors</p>
  <p>Explore mode at 1280 × 720 with reduced motion. Flags include door centers over 0.5 m outside the modeled fixed walkway and rotunda, rotundas more than one radius behind the door plane, or at least 10% of the aircraft silhouette hidden by modeled objects. These are review thresholds. Measurements describe the model only.</p>
  <p>Open an image for full size. Reproduce with the path on a local build.</p></header>
  <input id="filter" type="checkbox" ${count ? "checked" : ""}> <label for="filter">Show flagged views only</label><main>${cards}</main></html>`;
}

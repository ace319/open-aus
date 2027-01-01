// Run after npm run build. Set MAP_SHOTS=1 for same-window screenshots.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import {createServer} from 'node:http';
import {mkdir,readFile} from 'node:fs/promises';
if (process.env.MAP_SHOTS) await mkdir('.wrangler',{recursive:true});
const server=createServer(async(req,res)=>{
 let path=new URL(req.url,'http://localhost').pathname;
 if(path.endsWith('/'))path+='index.html';
 if(path.startsWith('/api/'))return res.writeHead(204).end();
 try{const data=await readFile('dist'+path); res.writeHead(200,{'Content-Type':({svg:'image/svg+xml',js:'text/javascript',css:'text/css',html:'text/html',png:'image/png',jpg:'image/jpeg',json:'application/json'})[path.split('.').pop()]||'application/octet-stream'});res.end(data)}catch{res.writeHead(404).end()}
});
await new Promise(r=>server.listen(0,'127.0.0.1',r));
const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,pipe:true});
try {
  const page=await browser.newPage();
  await page.setViewport({width:1360,height:800});
  await page.setRequestInterception(true);page.on('request',r=>r.url().startsWith('http://127.0.0.1:')||r.url().startsWith('blob:')||r.url().startsWith('data:')?r.continue():r.abort());
  const errors=[];
  page.on('pageerror', e=>errors.push(e.message));
  await page.goto('http://127.0.0.1:'+server.address().port+'/airport/?flights=explore&traffic=0&welcome=0&arrival=0');
  await page.waitForSelector('.ui-map .gate-heading',{visible:true,timeout:60000});

  const shot=async name=>process.env.MAP_SHOTS && page.screenshot({path:'.wrangler/'+name+'.jpg',quality:92});
  const sleep=ms=>new Promise(r=>setTimeout(r,ms));
  await sleep(800);
  await shot('wide');
  await page.click('.ui-map .gate-inlay');
  await shot('expanded');
  await page.click('.gate-dialog[open] [data-ref="18"]');
  await page.waitForSelector('.ui-map [aria-current][data-ref="18"]');
  await page.waitForSelector('.ui-card .x',{visible:true});
  await sleep(2800);
  await shot('gate-card');
  assert.match(await page.$eval('.ui-card',el=>el.textContent),/Gate 18/);
  // The aircraft card takes the place of the toolbar on narrow screens.
  // Enter and return to clear the card while retaining the aerial pose.
  await page.click('.ui-inside');
  await page.waitForSelector('.walk-map [aria-current][data-ref="18"]');
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.walk-fade')).opacity==='0');
  // Baggage claim has its own scene. Returning restores the selected gate and map.
  await page.select('.walk-go select','baggage');
  await page.waitForFunction(()=>__debug.walk.baggage && document.querySelector('.walk-level').textContent==='Back to terminal' && getComputedStyle(document.querySelector('.walk-fade')).opacity==='0');
  await page.waitForSelector('.walk-map',{hidden:true});
  await page.click('.walk-level');
  await page.waitForSelector('.walk-map [aria-current][data-ref="18"]',{visible:true});
  await page.waitForFunction(()=>!__debug.walk.baggage && getComputedStyle(document.querySelector('.walk-fade')).opacity==='0');
  await page.click('.walk-out');
  await page.waitForSelector('.ui-inside',{visible:true});
  await sleep(900);
  async function check(inside){
    const root=inside?'.walk':'.ui-map';
    const name=inside?'terminal':'aerial';
    const results=[];
    for (const width of [1360,1024,768,390,320]){
      await page.setViewport({width,height:800});
      await sleep(450);
      if (width===1360 || width===390) await shot(name+width);
      const boxes=await page.evaluate(({root,inside})=>{
        const rect=sel=>{const {x,y,width,height}=document.querySelector(sel).getBoundingClientRect();return [x,y,width,height]};
        return {switch:rect(inside?'.walk-out':'.ui-inside'),map:rect(root+' .gate-inlay'),camera:rect((inside?'.walk-options':'.ui-tools')+' .photo-camera'),help:rect(inside?'.walk-help':'[data-tool="help"]'),
        marker:rect(root+' .gate-marker').slice(0,2).map((v,i)=>Math.round(v+rect(root+' .gate-marker')[i+2]/2)),
        gate:document.querySelector(root+' [aria-current="location"]')?.textContent,
        positions:Array.from(document.querySelectorAll(root+' .gate-stop'),el=>[el.textContent,el.offsetTop,el.offsetLeft,getComputedStyle(el).color])}
      },{root,inside});
      console.log(name,width,{...boxes,positions:boxes.positions.length});
      results.push(boxes);
    }
    await page.setViewport({width:1360,height:800});
    return results;
  }
  const before=await check(false);
  await page.click('.ui-tools [data-tool="out"]');
  await sleep(750);
  await shot('aerialZoom');
  const zoomed=await page.$eval('.ui-map .gate-inlay',el=>{
    const {x,y,width,height}=el.getBoundingClientRect();
    return [x,y,width,height];
  });
  await page.click('.ui-tools [data-tool="in"]');
  await sleep(750);
  await page.click('.ui-tools .ui-inside');
  await page.waitForSelector('.walk-options .photo-camera',{visible:true,timeout:30000});
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.walk-fade')).opacity==='0');
  const after=await check(true);
  assert.deepEqual(zoomed,before[0].map);
  assert.deepEqual(after,before);
  assert.equal(new Set(before[0].positions.map(p=>p[0])).size,37);
  assert.equal(before[0].gate,'18');
  for (const ref of ['5','3']) {
    await page.select('.walk-go select',ref);
    await page.waitForSelector('.walk-map [data-ref="'+ref+'"][aria-current]',{timeout:6000});
    await sleep(700);
    await shot('gate-'+ref);
    const view=await page.evaluate(ref=>{
      const {camera,ui}=window.__debug;
      const plane=ui.inside.planeAt(ref);
      const {x,z}=camera.position, m=camera.matrixWorld.elements;
      // An empty gate should frame the end of its own bridge. An occupied
      // gate can frame any visible point along the fuselage.
      const targets=plane ? Array.from({length:9},(_,i)=>{
        const d=(i-4)*0.45*(plane[4]||0)/4;
        return [plane[0]+plane[2]*d,plane[1]+plane[3]*d];
      }) : [window.AUS.bridgePlan.find(b=>b.ref===ref).C];
      const alignment=Math.max(...targets.map(([a,b])=>
        ((x-a)*m[8]+(z-b)*m[10])/(Math.hypot(x-a,z-b)*Math.hypot(m[8],m[10]))));
      const nose=targets.at(-1);
      return {alignment,fov:camera.fov,closeup:ref==='3' && !!plane?.[4] && nose[1]<-70 && nose[0]>-15};
    },ref);
    assert.ok(view.alignment>0.999,'Camera aimed at Gate '+ref);
    if (view.closeup) assert.equal(view.fov,30);
    else assert.ok(view.fov>=32 && view.fov<=58);
  }
  await page.click('.walk-map');
  await page.click('.gate-dialog[open] [data-ref="13"]');
  await page.waitForSelector('.walk-map [data-ref="13"][aria-current]',{timeout:5000});
  await page.click('.walk-out');
  await page.waitForSelector('.ui-tools .photo-camera',{visible:true});
  await page.click('.ui-map .gate-inlay');
  await page.click('.gate-dialog[open] .gate-toggle');
  await page.waitForSelector('.gate-dialog[open] canvas',{visible:true});
  await page.keyboard.press('Escape');
  await page.waitForSelector('.gate-dialog[open]',{hidden:true});
  // Aim straight down at the middle of the real jet bridge, clear of
  // the aircraft mesh and gate label. A click should open the same card.
  await page.evaluate(()=>{
    const b=window.AUS.bridgePlan.find(b=>b.ref==='18');
    const x=(b.R[0]+b.C[0])/2, z=(b.R[1]+b.C[1])/2;
    window.__debug.fly({pos:[x,65,z+5],at:[x,6,z]},{snap:true});
  });
  await sleep(800);
  await page.mouse.click(680,400);
  await page.waitForSelector('.ui-card .x',{visible:true,timeout:5000});
  assert.match(await page.$eval('.ui-card',el=>el.textContent),/Gate 18/);
  await page.click('.ui-map .gate-inlay');
  const vacant=await page.evaluate(()=>window.AUS.bridgePlan.find(
    b=>!window.__debug.ui.inside.planeAt(b.ref))?.ref);
  assert.ok(vacant,'Expected a vacant bridge');
  await page.click('.gate-dialog[open] [data-ref="'+vacant+'"]');
  await page.waitForSelector('.ui-map [aria-current][data-ref="'+vacant+'"]',{timeout:5000});
  await sleep(1900);
  await shot('empty-bridge');
  assert.equal(await page.evaluate(()=>document.body.classList.contains('has-card')),false);
  assert.deepEqual(errors,[]);
} finally{await browser.close();server.close()}

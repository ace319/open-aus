import puppeteer from 'puppeteer-core';
import {readFile,mkdir} from 'node:fs/promises';
import {extname} from 'node:path';
import assert from 'node:assert/strict';
const mobile=process.argv.includes('--mobile');
await mkdir('.wrangler',{recursive:true});
const published=process.argv.includes('--pages') || process.argv.includes('--worker');
const site=process.argv.includes('--pages')?'https://ace319.github.io/open-aus/':
  published?'https://aus-live.aus-live.workers.dev/':'https://ace319.github.io/open-aus/';
const browser=await puppeteer.launch({channel:'chrome',headless:true,pipe:true,defaultViewport:mobile?{width:390,height:844,isMobile:true,hasTouch:true}:{width:1360,height:860}});
const errors=[],apis=[];
try{
 const page=await browser.newPage();
 page.on('pageerror',e=>{console.error(e.message);errors.push(e.message)});
 await page.evaluateOnNewDocument(()=>{window.now=Date.parse('2026-12-29T15:46:07Z');Date.now=()=>window.now});
 await page.setCacheEnabled(false);
 await page.setRequestInterception(true);
 page.on('request',async req=>{
  const url=new URL(req.url());
  if(['blob:','data:'].includes(url.protocol))return req.continue();
  if(url.pathname.startsWith('/api/')){apis.push(url.href);return req.abort();}
  if(!url.href.startsWith(site) && !(published && url.origin==='https://openausairport.com'))return req.abort();
  if(published)return req.continue();
  let file='dist/'+url.pathname.slice('/open-aus/'.length);
  if(file.endsWith('/'))file+='index.html';
  const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.bin':'application/octet-stream','.jpg':'image/jpeg'};
  try{
    const body=await readFile(file);
    return req.respond({contentType:types[extname(file)]||'application/octet-stream',body});
  }catch{return req.abort()}
 });
 await page.goto(site+'airport/?quality=full&activity=1&welcome=0',{waitUntil:'domcontentloaded'});
 await page.waitForFunction(()=>window.__ready?.detailAfterMs && window.__debug?.ui.items.length,{timeout:60000});
 const status=()=>page.evaluate(()=>[document.querySelector('.ui-hint').innerText,document.querySelector('[data-delayed]').textContent,__debug.ui.items.map(i=>[i.flight.ident,i.motion.pose.phase]),Array.from(document.querySelectorAll('.runway-tag:not([hidden])'),el=>[el.innerText,Math.round(el.getBoundingClientRect().x),Math.round(el.getBoundingClientRect().y)])]);
 console.log('start',JSON.stringify(await status()));
 const openList=async()=>{if(!await page.$('.ui-feed.open')) await page.click('.ui-field');};
 await openList();
 await page.waitForFunction(()=>document.querySelector('.ui-feed .now').textContent.includes('American 2604'));
 await page.click('[data-filter="departure"]');
 await page.waitForFunction(()=>document.querySelector('.ui-feed .now').textContent.includes('Southwest 345'));
 await page.click('[data-watch-film]');
 await page.waitForFunction(()=>{
   const video=document.querySelector('.ui-film video');
   return video.currentTime>0 && Math.abs(video.duration-30)<.1;
 },{timeout:15000});
 await page.click('.film-preview button');
 if(await page.$('.ui-feed.open')) await page.click('.ui-feed-btn');
 await page.click('.box-views [data-to="field"]');
 await page.waitForSelector('[data-to="field"][aria-pressed="true"]');
 await page.waitForFunction(()=>__debug.camera.position.y>3500,{timeout:20000});
 const wait=ms=>new Promise(r=>setTimeout(r,ms));
 await wait(1600);
 const wide=await status();
 console.log('wide',JSON.stringify(wide));
 assert.match(wide[1],/Replay/);
 for(const id of ['SWA345','AAL2604'])assert.ok(wide[3].some(([flight])=>flight===id),id);
 await page.screenshot({path:'.wrangler/'+(mobile?'mobile-':'')+'field-review.jpg',quality:90});
 const jump=async time=>{
   await page.evaluate(t=>{window.now=Date.parse(t);document.dispatchEvent(new Event('visibilitychange'))},time);
   await wait(450);
 };
 // Re-enter the overview from a moving flight with the tracking camera active.
 const view=()=>page.evaluate(()=>{
   const {camera,controls,ui}=__debug;
   return {selected:ui.selected?.flight?.ident??null,pose:[...camera.position.toArray(),...controls.target.toArray(),camera.fov]};
 });
 const baseline=await view();
 const screen=page.viewport();
 const assertRunways=async()=>{
   await page.waitForFunction(()=>AUS.field.runways.every(r=>[r.p[0],r.p.at(-1)].every(([x,z])=>{
     const p=new __debug.THREE.Vector3(x,0,z).project(__debug.camera);
     return Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))<=1;
   })),{timeout:9000});
 };
 await page.setViewport({...screen,width:screen.height,height:screen.width});
 await wait(450);
 await assertRunways();
 await page.setViewport(screen);
 await wait(450);
 await assertRunways();
 await openList();
 await page.click('[data-filter="moving"]');
 await page.click('.ui-feed .now [data-ident="SWA345"]');
 await page.waitForFunction(()=>__debug.ui.selected?.flight?.ident==='SWA345');
 await jump('2026-12-29T15:46:11Z');
 // The card has the bottom of the screen to itself, so close it to reach the views.
 await page.click('.ui-card .x');
 await page.click('.box-views [data-to="field"]');
 await page.waitForFunction(()=>__debug.camera.position.y>3500);
 await wait(1800);
 const returned=await view();
 await jump('2026-12-29T15:46:18Z');
 const later=await view();
 console.log('follow to overview',baseline,returned,later);
 for(const v of [returned,later]){
   assert.equal(v.selected,null);
   assert.ok(v.pose.every((x,i)=>Math.abs(x-baseline.pose[i])<.1),'overview camera drift');
 }
 for(const id of ['SWA345','AAL2604'])assert.ok((await status())[3].some(([flight])=>flight===id),id);
 console.log('after',JSON.stringify(await status()));
 await page.screenshot({path:'.wrangler/'+(mobile?'mobile-':'')+'field-review2.jpg',quality:90});
 const tag=await page.evaluateHandle(()=>Array.from(document.querySelectorAll('.runway-tag')).find(el=>el.textContent==='SWA345'));
 await tag.asElement().click();
 await page.waitForFunction(()=>document.querySelector('.ui-card h2').innerText==='Southwest 345',{timeout:5000});
 const phase=()=>page.$eval('.ui-card .where',el=>el.innerText.trim());
 assert.equal(await phase(),'Takeoff roll');
 await page.click('[data-act="cockpit"]');
 await page.waitForFunction(()=>window.__debug.cockpit?.on);
 assert.equal(await page.evaluate(()=>__debug.cockpit.item.flight.ident),'SWA345');
 await page.screenshot({path:'.wrangler/'+(mobile?'mobile-':'')+'roll345.jpg',quality:90});
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!__debug.cockpit.on);
 await jump('2026-12-29T15:46:35Z');
 assert.equal(await phase(),'Rotating');
 await jump('2026-12-29T15:46:42Z');
 assert.equal(await phase(),'Climbing');
 // The words over the cockpit, the altimeter and the last report all count feet above sea level.
 await page.click('[data-act="cockpit"]');
 await page.waitForFunction(()=>window.__debug.cockpit?.on);
 await wait(900);
 const heights=await page.evaluate(()=>({said:+document.querySelector('.cockpit-title [data-line]').textContent.match(/([\d,]+) ft$/)[1].replace(',',''),altimeter:__debug.cockpit.read().feet,report:__debug.cockpit.item.flight.row.alt}));
 console.log('altitude',heights);
 assert.ok(Math.abs(heights.said-heights.altimeter)<=30 && heights.report>=542 && Math.abs(heights.altimeter-heights.report)<500);
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!__debug.cockpit.on);
 await jump('2026-12-29T15:07:26Z');
 await jump('2026-12-29T15:07:29.9Z');
 await jump('2026-12-29T15:07:32Z');
 await jump('2026-12-29T15:07:40Z');
 const pose=await page.evaluate(()=>__debug.ui.items.find(i=>i.flight.ident==='SWA428')?.motion.pose);
 console.log('climb',pose);
 assert.ok(pose?.pitch>.05 && pose.height>30);
 await jump('2026-12-30T05:59:58Z');
 console.log('before midnight',JSON.stringify(await status()));
 await jump('2026-12-30T06:00:02Z');
 console.log('midnight',JSON.stringify(await status()));
 assert.ok(await page.evaluate(()=>__debug.ui.items.every(i=>i.flight.row.simulatedBoard)));
 // The same morning must come back after midnight, including real motion.
 await jump('2026-12-30T11:23:50Z');
 await page.evaluate(()=>document.querySelector('.has-card .ui-card .x')?.click());
 await openList();
 await page.click('[data-filter="moving"]');
 const row='.ui-feed .now [data-ident="AAL1593"]';
 await page.waitForSelector(row,{visible:true,timeout:8000});
 await page.click(row);
 await page.waitForFunction(()=>__debug.ui.selected?.flight?.ident==='AAL1593');
 const aircraft=()=>page.evaluate(()=>{
   const {ui,camera,controls}=__debug,p=ui.selected.center.clone().project(camera);
   return {position:ui.selected.center.toArray(),visible:Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))<=1,
     distance:camera.position.distanceTo(controls.target)};
 });
 const start=await aircraft();
 await page.mouse.move(screen.width*.54,screen.height*.42);
 await page.mouse.wheel({deltaY:-240});
 await wait(1100);
 await jump('2026-12-30T11:23:54Z');
 const zoomed=await aircraft();
 console.log('post-midnight zoom',start,zoomed);
 assert.ok(zoomed.visible && zoomed.distance<start.distance);
 assert.ok(Math.hypot(...zoomed.position.map((v,i)=>v-start.position[i]))>50);
 await jump('2026-12-30T11:24:14Z');
 const nextReport=await aircraft();
 assert.ok(nextReport.visible && Math.hypot(...nextReport.position.map((v,i)=>v-zoomed.position[i]))>500);
 await jump('2026-12-30T11:24:32Z');
 const beforeRefresh=await aircraft();
 // Run the clock through the handoff. At the exact refresh instant the
 // motion engine deliberately starts from the last displayed position.
 await page.evaluate(()=>{
   const start=performance.now();
   Date.now=()=>window.now+Math.floor(performance.now()-start);
 });
 try{
   await wait(4400);
   const afterRefresh=await aircraft();
   console.log('Across refresh',beforeRefresh.position,afterRefresh.position);
   assert.ok(afterRefresh.visible && Math.hypot(...afterRefresh.position.map((v,i)=>v-beforeRefresh.position[i]))>300);
 }finally{await page.evaluate(()=>{Date.now=()=>window.now;});}
 await page.keyboard.press('Escape');
 await page.waitForSelector('.ui-feed.open',{visible:true,timeout:5000});
 await page.keyboard.press('Escape');
 await page.waitForFunction(()=>!document.querySelector('.ui-feed.open') && !__debug.ui.selected,{timeout:5000});
 await jump('2026-12-29T11:23:21Z');
 await page.evaluate(()=>document.querySelector('.has-card .ui-card .x')?.click());
 await openList();
 console.log('queue',await page.$eval('.ui-feed .now',el=>el.innerText));
 if(await page.$('.ui-feed.open')) await page.click('.ui-feed-btn');
 await page.click('.box-views [data-to="field"]');
 await page.waitForSelector('[data-to="field"][aria-pressed="true"]');
 await wait(2200);
 const labels=(await status())[3];
 console.log('queue labels',JSON.stringify(labels));
 for(const id of ['SWA286','SWA205']) assert.ok(labels.some(([flight])=>flight===id),id);
 await page.screenshot({path:'.wrangler/'+(mobile?'mobile-':'')+'queue37.jpg',quality:90});
 console.log({errors,apis});
 assert.deepEqual(apis,[]);assert.deepEqual(errors,[]);
}finally{await browser.close()}

// Run after npm run build against a local static preview. Reproduce the Pages
// workflow's simulation link without calling any live providers.
// CHROME_PATH=/path/to/chrome node tools/check-preload.mjs http://localhost:8796/ 60000
// With no dwell argument, check both immediate entry and a preloaded terminal.
// Repeat with "0 5" for five immediate clicks and compare with the base branch
// on the same machine. Set IMMEDIATE_BUDGET_MS to enforce that local budget.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import {setTimeout as wait} from 'node:timers/promises';

const home=new URL(process.argv[2]||'http://127.0.0.1:8796/');
assert(['localhost','127.0.0.1'].includes(home.hostname));
const response=await fetch(home,{redirect:'error'});
assert(response.ok);
const html=(await response.text()).replace("'airport/'","'airport/?flights=explore'");
const runs=Number(process.argv[4]||1);
assert(Number.isInteger(runs)&&runs>0);
for(const dwell of process.argv[3]===undefined ? [0,'ready'] : [Number(process.argv[3])]) await check(dwell);
async function check(dwell){
  assert(dwell==='ready'||(Number.isFinite(dwell)&&dwell>=0));
  const warm=dwell==='ready'||dwell>=60000;
  const times=[];
  for(let i=0;i<runs;i++){
    const browser=await puppeteer.launch({...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'}),headless:true,pipe:true,
      defaultViewport:{width:1366,height:768,deviceScaleFactor:2}});
    try{
      const page=(await browser.pages())[0], errors=[];
      const session=await page.createCDPSession();
      await session.send('Network.enable');
      await session.send('Network.emulateNetworkConditions',{offline:false,latency:30,
        downloadThroughput:6250000,uploadThroughput:6250000});
      page.on('pageerror',e=>errors.push(e.message));
      await page.setRequestInterception(true);
      page.on('request',r=>{
        if(r.url()===home.href) return r.respond({contentType:'text/html;charset=utf-8',body:html});
        if(r.url().startsWith(home.origin+'/')&&!r.url().includes('/api/')) return r.continue();
        return r.respond({status:503,body:''});
      });
      await page.evaluateOnNewDocument(()=>{
        if(window!==top) return;
        document.addEventListener('pointerdown',e=>{
          window.pressed=e.timeStamp;
          function check(){
            const frame=document.getElementById('viewer'), viewer=frame.contentWindow;
            if(!frame.inert && viewer.performance.getEntriesByName('aus-interactive').length &&
              document.elementFromPoint(innerWidth/2,innerHeight/2)===frame){
              requestAnimationFrame(()=>window.viewMs=Math.round(performance.now()-pressed));
            }else requestAnimationFrame(check);
          }
          requestAnimationFrame(check);
        },{once:true});
      });
      const loaded=page.goto(home.href,{waitUntil:'domcontentloaded'});
      const button=await page.waitForSelector('#airport',{visible:true});
      const box=await button.boundingBox();
      if(dwell && dwell!=='ready') await wait(dwell);
      if(warm){
        await page.waitForFunction(()=>document.getElementById('viewer')?.contentWindow
          ?.performance.getEntriesByName('arrival-preloaded').length,{timeout:60000});
        const preload=await page.evaluate(()=>{
          const frame=document.getElementById('viewer'), w=frame.contentWindow;
          const {scene,groups,traffic}=w.__debug;
          window.preloadedScene=scene;
          return {inert:frame.inert,terminal:groups.terminal.parent===scene,
            clock:traffic.clock,motion:w.performance.getEntriesByName('arrival-motion').length};
        });
        assert.deepEqual(preload,{inert:true,terminal:true,clock:0,motion:0});
        await wait(200);
        assert.equal(await page.evaluate(()=>document.getElementById('viewer').contentWindow.__debug.traffic.clock),0);
      }
      await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
      await page.waitForFunction(()=>Number.isFinite(window.viewMs),{timeout:15000});
      await loaded;
      const result=await page.evaluate(()=>{
        const w=document.getElementById('viewer').contentWindow;
        return {click:Math.round(pressed),viewMs,sameScene:!window.preloadedScene||preloadedScene===w.__debug.scene,
          search:!!w.document.querySelector('.ui-search input')?.offsetWidth,mode:w.location.search};
      });
      console.log(result);
      assert.equal(result.mode,'?flights=explore');
      assert(result.sameScene&&result.search);
      times.push(result.viewMs);
      const viewer=await (await page.$('#viewer')).contentFrame();
      // Explore exposes the approach first. Wait for the controls to be visible.
      await viewer.waitForFunction(()=>window.__debug?.ui && !document.body.classList.contains('approaching')
        && getComputedStyle(document.querySelector('.ui-search input')).visibility==='visible',{timeout:60000});
      await viewer.focus('.ui-search input');
      await page.keyboard.sendCharacter('Gate 18');
      await viewer.waitForSelector('.ui-search .ui-row',{visible:true});
      await page.keyboard.press('Enter');
      await viewer.waitForSelector('.ui-card .x',{visible:true,timeout:5000});
      assert(await viewer.evaluate(()=>__debug.ui.items.some(item=>item.group===__debug.ui.selectedGroup&&String(item.gate)==='18')));
      console.log('Explore to Gate 18 card (ms)',await page.evaluate(()=>Math.round(performance.now()-pressed)));
      await viewer.waitForFunction(()=>__debug.traffic.clock>0,{timeout:10000});
      // The horizon now finishes after entry. Verify all layers in the reused scene.
      await viewer.waitForFunction(()=>window.__ready?.landscapeAfterMs,{timeout:90000});
      const state=await viewer.evaluate(()=>{
        const {groups,scene}=__debug;
        return {pieces:__ready.pieces,progress:!!document.querySelector('.ui-landscape'),
          attached:Object.keys(groups).filter(k=>groups[k].parent===scene&&groups[k].visible)};
      });
      assert.equal(state.progress,false);
      for(const name of ['terminal','bridges','runway','markings','vehicles','context','airside','landside','ground','horizon']){
        assert.equal(state.pieces[name],'ok',name);
        assert(state.attached.includes(name),name);
      }
      assert.deepEqual(errors,[]);
    }finally{await browser.close()}
  }
  console.log('Explore to viewer (ms)',dwell,times);
  const budget=warm ? 1000 : Number(process.env.IMMEDIATE_BUDGET_MS);
  if(Number.isFinite(budget)) assert(times.filter(ms=>ms<budget).length>=Math.ceil(.8*runs));
}

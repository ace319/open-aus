// Run after npm run build. Only the packaged replay and local assets are used.
import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import puppeteer from 'puppeteer-core';
import {server} from './visitor-server.mjs';
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
const chrome=process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'};
const browser=await puppeteer.launch({...chrome,headless:true,pipe:true,defaultViewport:{width:1140,height:710}});
try {
  const page=await browser.newPage(), errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  await page.setRequestInterception(true);
  page.on('request',r=>r.url().startsWith(origin+'/')&&!r.url().includes('/api/')||/^(blob:|data:)/.test(r.url())?r.continue():r.abort());
  await page.evaluateOnNewDocument(()=>{
    Date.now=()=>Date.parse('2026-12-29T21:17:00-06:00')+performance.now();
  });
  const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function shot(name){
    if(!process.env.CLAIM_SHOTS) return;
    await mkdir('.wrangler',{recursive:true});
    await wait(700);
    await page.screenshot({path:'.wrangler/claim-'+name+'.jpg',quality:91});
  }
  const ready=()=>page.waitForFunction(()=>window.__debug?.walk?.baggage &&
    document.querySelector('.walk-bags')?.offsetWidth && !document.querySelector('.walk-curb').hidden,{timeout:60000});
  const carousels=origin+'/airport/?flights=replay&place=inside&area=carousels';
  await page.goto(carousels,{waitUntil:'domcontentloaded'});
  await ready();
  await shot('hall');
  await page.click('.walk-bags');
  await page.waitForSelector('.bag-rows button:enabled',{visible:true});
  await shot('flights');
  await page.type('.bag-board input','wn 4741');
  assert.deepEqual(await page.$$eval('.bag-rows button',buttons=>buttons.map(b=>b.firstChild.textContent)),['WN4741']);
  const number=await page.$eval('.bag-rows button',b=>+b.lastChild.textContent);
  await page.click('.bag-rows button');
  await page.waitForFunction(n=>{
    const w=__debug.walk,b=w.baggage.plan.belts[n-1];
    return Math.hypot(w.at.x-b.x,w.at.z-b.z+10.6)<.45 && !document.querySelector('.walk-curb').hidden;
  },{timeout:30000},number);
  await shot('belt');
  console.log('Flight search led to carousel',number);
  await page.click('.walk-curb');
  await page.waitForFunction(()=>__debug.walk.at.z < -62.5 && !document.querySelector('.walk-curb').hidden,{timeout:30000});
  await shot('pickup');
  const [x,y]=await page.evaluate(()=>{
    const {camera,THREE,walk}=__debug;
    const pt=new THREE.Vector3(walk.at.x-5,walk.baggage.plan.floor,-63).project(camera);
    return [(1+pt.x)*innerWidth/2,(1-pt.y)*innerHeight/2];
  });
  assert.ok(x>0 && x<1140 && y>0 && y<710);
  const start=await page.evaluate(()=>__debug.walk.at.x);
  await page.mouse.click(x,y);
  await page.waitForFunction(s=>__debug.walk.at.x<s-3 && !document.querySelector('.walk-curb').hidden,{timeout:15000},start);
  await page.click('.walk-curb');
  await page.waitForFunction(()=>__debug.walk.at.z>-57.5 && !document.querySelector('.walk-curb').hidden,{timeout:30000});
  console.log('Walked outside, clicked the sidewalk and returned inside');
  // Mobile emulation reloads the page after the viewer has removed the
  // replay parameter. Reopen the fixture so this check stays offline.
  await page.goto('about:blank');
  await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
  await page.goto(carousels,{waitUntil:'domcontentloaded'});
  await ready();
  assert.equal(await page.evaluate(()=>AUS.live.replay),true);
  await shot('phone');
  await page.tap('.walk-bags');
  await page.waitForSelector('.bag-rows button:enabled',{visible:true});
  await shot('list');
  assert.ok(await page.$eval('.bag-board',el=>el.scrollWidth<=el.clientWidth && el.getBoundingClientRect().right<=innerWidth));
  await page.tap('.bag-board header button');
  await page.select('[data-gate]','claim8');
  await page.waitForFunction(()=>document.querySelector('.walk [data-where]').textContent==='International baggage claim');
  await shot('international');
  assert.deepEqual(errors,[]);
  console.log('Phone board and international claim passed');
} finally {
  await browser.close();
  server.close();
}

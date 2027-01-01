import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const url=new URL('/airport/?flights=reports&activity=1&welcome=0&quality=lite',process.argv[2]||'http://127.0.0.1:8795');
const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,pipe:true,defaultViewport:{width:1360,height:844}});
try{
 const p=await browser.newPage(),errors=[],requests=[];
 p.on('pageerror',e=>{errors.push(e.message);console.error(e.stack)});
 p.on('console',m=>{if(m.type()==='error')console.log(m.text().slice(0,220))});
 p.on('request',r=>{if(r.url().includes('/api/'))requests.push(r.url())});
 await p.goto(url.href,{waitUntil:'domcontentloaded'});
 const ready=()=>window.__ready?.ui &&
   [...document.querySelectorAll('[data-reported],[data-metar],[data-faa],[data-runways]')]
     .every(el=>!/^Loading|^Checking (conditions|runways|advisories)/.test(el.textContent));
 await p.waitForFunction(ready,{timeout:55000,polling:250}).catch(async err=>{
   console.error(await p.evaluate(()=>[...document.querySelectorAll('[data-reported],[data-metar],[data-faa],[data-runways]')].map(el=>el.textContent)));
   throw err;
 });
 const result=await p.evaluate(()=>({
   graphics:document.querySelector('.ui-renderer').textContent,
   positions:document.querySelector('[data-reported]').textContent,
   runways:document.querySelector('[data-runways]').textContent,
   weather:document.querySelector('[data-metar]').textContent, faa:document.querySelector('[data-faa]').textContent,
   docked:AUS.bridgePlan.filter(b=>b.docked).length,
   tracked:__debug.ui.items.length, activity:document.querySelectorAll('.ui-feed .now .row').length,
   aircraft:__debug.groups.aircraft.children.length, allLive:__debug.ui.items.every(i=>i.flight.live && !i.gate),
   toolbar:!!document.querySelector('.ui-traffic,[data-play],[data-rate],[data-skip]'),
   layers:window.__ready.pieces
 }));
 console.log(result);
 assert.match(result.positions,/^\d+ aircraft/);
 assert.equal(result.toolbar,false);
 assert.equal(result.docked,0);
 assert.equal(result.allLive,true);
 assert.equal(result.tracked,result.activity);
 assert.equal(result.tracked,result.aircraft);
 assert.doesNotMatch(result.positions+result.faa+result.weather,/unavailable|automatically/i);
 assert(!requests.some(u=>u.includes('/api/aus-flights')));
 if(process.env.SHOT) await p.screenshot({path:process.env.SHOT+'.jpg',quality:85});
 if(result.activity){
   await p.click('.ui-feed .now .row');
   await p.waitForSelector('.has-card [data-observation]');
   const card=await p.$eval('.ui-card',e=>e.innerText);
   assert.match(card,/Reported position|Estimated position|Estimate held/);
   assert.ok(await p.$eval('[data-location]',e=>e.innerText.length>0));
   const id=await p.evaluate(()=>__debug.ui.items[0].flight.ident);
   assert(card.includes(id));
   await p.click('.ui-card .x');
   await p.type('.ui-search input',id);
   await p.click('.ui-results .ui-row');
   assert((await p.$eval('.ui-card',e=>e.innerText)).includes(id));
   await p.click('.ui-card .x');
 }
 await p.setViewport({width:390,height:844});
 await p.click('.ui-about-btn');
 await p.waitForSelector('.ui-about.open');
 assert(await p.$eval('[data-metar]',e=>e.innerText.includes('Observed')));
 assert.deepEqual(errors,[]);
 console.log('Feed integration passed');
}finally{await browser.close()}

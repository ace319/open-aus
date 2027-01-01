import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
const url=new URL('/airport/?flights=reports&activity=1&welcome=0',process.argv[2]||'http://127.0.0.1:8795');
const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,pipe:true,defaultViewport:{width:1360,height:844}});
try{
 const page=await browser.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await page.setRequestInterception(true);
 page.on('request',r=>{
   if(r.url().endsWith('/api/aus-traffic')) return r.respond({status:502,body:'{}'});
   if(r.url().includes('/api/')) return r.respond({status:503,body:'{}'});
   return r.continue();
 });
 await page.goto(url.href,{waitUntil:'domcontentloaded'});
 await page.waitForSelector('[data-sample]',{visible:true,timeout:60000});
 await page.click('[data-sample]');
 await page.waitForSelector('.ui-feed .now .row',{visible:true});
 const stamp=await page.$eval('[data-reported]',e=>e.innerText);
 assert.match(stamp,/Recorded/);
 const count=await page.$$eval('.ui-feed .now .row',rows=>rows.length);
 assert.equal(count,12);
 assert.equal(await page.$eval('[data-feed-credit] a',a=>a.hostname),'www.adsb.lol');
 if(process.env.SHOT) await page.screenshot({path:process.env.SHOT+'.jpg',quality:90});
 const service=await page.evaluate(()=>__debug.ui.items.find(i=>i.flight?.ident==='SKW3876').flight.partner);
 assert.equal(service.number,'DL3876');
 await page.type('.ui-search input','DL3876');
 await page.waitForSelector('.ui-row',{visible:true});
 await page.click('.ui-row');
 const card=await page.$eval('.ui-card',e=>e.innerText);
 assert.match(card,/Delta Connection/i);
 assert.match(card,/Embraer E175/);
 assert.match(card,/Operated by SkyWest · SKW3876/);
 assert.match(await page.$eval('.ui-card',e=>e.innerText),/Recorded/);
 // SKW3876 reports 239.4 knots. Convert the raw value before rounding.
 const speed=()=>page.$eval('.ui-speed span',e=>e.textContent);
 assert.equal(await speed(),'275 mph');
 await page.click('.ui-speed');
 assert.match(await page.$eval('.ui-speed-info',e=>e.innerText),/275 mph · 443 km\/h · 239 kt/);
 await page.click('.ui-speed');
 assert.equal(await page.$eval('.ui-speed-info',e=>e.hidden),true);
 await page.click('.ui-about-btn');
 await page.click('.ui-about details:has([data-speed-unit]) summary');
 for(const [unit,value] of [['kt','239 kt'],['km/h','443 km/h']]){
   await page.select('[data-speed-unit]',unit);
   assert.equal(await speed(),value);
 }
 // Reopen on a phone-sized Explore view. Simulated speeds arrive in m/s.
 await page.setViewport({width:390,height:844,hasTouch:true,isMobile:true});
 await page.goto(url.origin+'/airport/?flights=explore&welcome=0&quality=lite&pick=gate-9',{waitUntil:'domcontentloaded'});
 await page.waitForSelector('[data-speed-unit]',{timeout:60000});
 assert.equal(await page.$eval('[data-speed-unit]',e=>e.value),'km/h');
 await page.waitForSelector('[data-depart]',{visible:true,timeout:15000});
 await page.tap('[data-depart]');
 await page.waitForSelector('.ui-speed',{visible:true,timeout:15000});
 assert.match(await speed(),/ km\/h$/);
 await page.tap('.ui-speed');
 await page.waitForSelector('.ui-speed-info',{visible:true,timeout:3000});
 assert.match(await page.$eval('.ui-speed-info',e=>e.innerText),/nautical mile per hour/);
 assert.deepEqual(errors,[]);
 console.log('Outage recovery and recorded aircraft selection passed',stamp,count);
}finally{await browser.close()}

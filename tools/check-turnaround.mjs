// Exercise the live roster with an inferred gate and then a changed callsign.
// Loopback viewer only, with all provider requests intercepted.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const url=new URL('/airport/?flights=reports&welcome=0&activity=1&quality=lite',process.argv[2]||'http://127.0.0.1:8797');
if(!['localhost','127.0.0.1'].includes(url.hostname)) throw Error('Local preview only');
const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless:true,pipe:true,defaultViewport:{width:1360,height:860}});
try{
  const page=await browser.newPage(), errors=[];
  const now=Date.now();
  let calls=0;
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
  await page.evaluateOnNewDocument(t=>{window.clock=t;Date.now=()=>window.clock;},now);
  await page.setRequestInterception(true);
  page.on('request',req=>{
    const u=new URL(req.url());
    if(u.protocol==='data:'||u.protocol==='blob:') return req.continue();
    if(u.origin!==url.origin) return req.abort();
    if(!u.pathname.startsWith('/api/'))return req.continue();
    if(u.pathname!=='/api/aus-traffic')return req.respond({status:503,body:'{}'});
    const stage=calls++,at=now+stage*30000;
    const row={ident:'UAL222',special:'stars-stripes',trackId:'demo',type:'B738',lat:30.202-145/110860,lon:-97.6625-412/96210,at,
      alt:'ground',knots:9,heading:89,track:89};
    const stand={gate:'19',ident:'UAL100',special:'stars-stripes',type:'B738',at:now-60000,from:'IAH',outbound:'UAL222',outboundTo:'DEN',gateSource:'Demo board'};
    const data={source:'Demo',preview:'demo',fetched:at,asOf:at,nextRefresh:at+15000,
      aircraft:stage===1?[row]:[],stands:stage===0?[stand]:[]};
    return req.respond({status:200,contentType:'application/json',body:JSON.stringify(data)});
  });
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__debug?.ui.items.length===1 && window.__ready?.ui,{timeout:45000});
  const state=()=>page.evaluate(()=>[__debug.ui.items.length,AUS.park.length,AUS.gates.find(g=>g.ref==='19')?.parked?.gate||null]);
  assert.deepEqual(await state(),[1,1,'19']);
  await page.click('[data-filter="arrival"]');
  assert.match(await page.$eval('.ui-feed .now',el=>el.innerText),/Gate 19 · inferred/);
  assert.match(await page.$eval('.ui-feed .now',el=>el.innerText),/Next UAL222 → DEN/);
  await page.type('.ui-search input','Denver');
  await page.waitForSelector('.ui-row',{visible:true,timeout:5000});
  assert.match(await page.$eval('.ui-row',el=>el.innerText),/Next UAL222 → DEN/);
  await page.click('.ui-search input',{clickCount:3});
  await page.keyboard.press('Backspace');
  await page.type('.ui-search input','UA 0222');
  await page.waitForSelector('.ui-row',{visible:true,timeout:5000});
  await page.click('.ui-row');
  const card=()=>page.$eval('.ui-card',e=>e.innerText);
  assert.match(await card(),/Next departure · UAL222 to DEN/);
  assert.match(await card(),/Stars and Stripes/);
  assert.match(await card(),/Occupancy inferred/);
  assert.doesNotMatch(await card(),/0 (mph|km\/h|kt)|Reported position/);
  assert.equal(await page.$eval('[data-telemetry]',el=>el.hidden),true);
  if(process.env.SHOT)await page.screenshot({path:process.env.SHOT+'-gate.jpg',quality:90});
  const step=ms=>page.evaluate(t=>{window.clock=t;document.dispatchEvent(new Event('visibilitychange'));},now+ms);
  await step(30000);
  await page.waitForFunction(()=>__debug.ui.items[0]?.flight.ident==='UAL222',{timeout:6000});
  assert.deepEqual(await state(),[1,0,null]);
  assert.match(await card(),/Last gate 19 · Arrived as UAL100/);
  assert.match(await card(),/Stars and Stripes/);
  await step(60000);
  await page.waitForFunction(()=>__debug.ui.items.length===0,{timeout:6000});
  assert.deepEqual(await state(),[0,0,null]);
  assert.deepEqual(errors,[]);
  console.log('Gate search, boarding bridge, inferred label, next flight, selected aircraft and departure clearance passed');
}finally{await browser.close();}

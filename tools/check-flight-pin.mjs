// Local viewer with intercepted data. No requests to live providers.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const url=new URL('/airport/?flights=reports&pin=AA0596&activity=1&welcome=0&quality=lite',
  process.argv[2]||'http://127.0.0.1:8798');
assert(['localhost','127.0.0.1'].includes(url.hostname));
const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless:true,pipe:true,defaultViewport:{width:1360,height:860}});
try{
  const page=await browser.newPage(), errors=[];
  const now=Date.parse('2026-12-28T22:28:00Z');
  let stage=0;
  page.on('pageerror',e=>errors.push(e.message));
  await page.evaluateOnNewDocument(t=>{window.clock=t;Date.now=()=>window.clock;},now);
  await page.setRequestInterception(true);
  page.on('request',req=>{
    const u=new URL(req.url());
    if(['data:','blob:'].includes(u.protocol)) return req.continue();
    if(u.origin!==url.origin) return req.abort();
    if(!u.pathname.startsWith('/api/'))return req.continue();
    if(u.pathname!=='/api/aus-traffic')return req.respond({status:503,body:'{}'});
    const at=now+stage*30000;
    const row={ident:'AAL0596',type:'A319',trackId:'fixture',lat:30.154,lon:-97.662,
      at,alt:1100,knots:144,heading:1,track:1,climb:-700,boardLeg:'DFW-AUS'};
    const pinned={ident:'AAL596',legs:[{arrival:true,city:'DFW',status:'On time',at:now+600000,gate:stage?'25':'28'}]};
    const report={source:'Local ADS-B',fetched:at,asOf:at,nextRefresh:at+15000,
      aircraft:stage===1?[row]:[],pinned:u.searchParams.get('pin')==='AA596'?pinned:null};
    return req.respond({status:200,contentType:'application/json',body:JSON.stringify(report)});
  });
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  const waitFor=text=>page.waitForFunction(t=>document.querySelector('.flight-pin')?.innerText.includes(t),{timeout:40000},text);
  await waitFor('Gate 28');
  assert.equal(await page.$eval('[data-focus-pin]',el=>el.disabled),true);
  const advance=async n=>{
    stage=n;
    await page.evaluate(t=>{window.clock=t;document.dispatchEvent(new Event('visibilitychange'));},now+n*30000);
  };
  await advance(1);
  await waitFor('Gate 25');
  await page.click('[data-focus-pin]');
  await page.waitForFunction(()=>__debug.ui.selectedGroup===__debug.ui.items[0]?.group,{timeout:4000});
  await advance(2);
  await waitFor('Last seen');
  assert.equal(await page.$eval('[data-focus-pin]',el=>el.disabled),true);
  url.searchParams.delete('pin');
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await waitFor('Gate 25');
  await page.click('[data-unpin]');
  assert.equal(await page.evaluate(()=>localStorage.getItem('aus.pinnedFlight')),null);
  assert.equal(await page.$('.flight-pin'),null);
  assert.deepEqual(errors,[]);
  console.log('Flight pin passed schedule, gate change, aircraft selection, signal loss, persistence and unpin checks');
}finally{await browser.close();}

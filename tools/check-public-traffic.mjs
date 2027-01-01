// Run after npm run build. Serve local assets under the production origin
// in Chrome and route fake ADS-B reports through the Worker's CORS handler.
import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {route} from '../worker/board.mjs';
const site='https://openausairport.com/';
const worker='https://openausairport.com';
const browser=await puppeteer.launch({
  ...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
  headless:true,pipe:true,args:['--host-resolver-rules=MAP * ~NOTFOUND'],
  defaultViewport:{width:390,height:844}
});
const types={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json',
  '.jpg':'image/jpeg','.woff2':'font/woff2','.svg':'image/svg+xml'};
try{
  const page=await browser.newPage(),errors=[],calls=[];
  let state='live', delayed=false;
  const scheduledAt = Date.now()+1200000;
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  await page.setRequestInterception(true);
  page.on('request',async req=>{
    const url=new URL(req.url());
    if(url.pathname.startsWith('/api/')){
      calls.push(url.href);
      const origin=req.headers().origin;
      if(url.origin!==worker || (origin && origin!==worker) || req.headers().authorization){
        errors.push('Unexpected API request '+url.href);return req.abort();
      }
      const now=Date.now();
      // The flight list reads the airport board, which has ticket numbers where aircraft report SWA443; the aircraft come from the traffic feed.
      if(url.pathname.endsWith('/aus-fids') && ['turn','estimate','pushback'].includes(state)) return req.respond({status:200,
        headers:{Date:new Date(now).toUTCString()},contentType:'application/json',
        body:JSON.stringify({source:'AUS WebFIDS',asOf:now,nextRefresh:now+60000,arrivals:[],
          departures:[{number:'WN443',city:'Tulsa',code:'TUL',gate:'20',at:now+1200000,status:'On Time'},
            {number:'WN999',city:'Dallas',code:'DAL',gate:'',at:now+4800000,status:'Scheduled'},
            {number:'WN123',city:'Denver',code:'DEN',scheduledAt,gate:delayed?'12':'5',
              at:scheduledAt+(delayed?1200000:0),status:delayed?'Estimated':'On Time'}]})});
      const env={TRAFFIC_DAILY_LIMIT:480,BOARD:{getByName:()=>({fetch:()=>{
        if(state==='down') return new Response('{}',{status:503});
        if(state==='estimate') return Response.json({source:'Board',gatesOnly:true,asOf:now,aircraft:[],stands:[],
          movements:[{trackId:'abc123',ident:'SWA443',type:'B738',arrival:false,gate:'20',city:'TUL',at:now-125000}],
          nextRefresh:now+60000},{headers:{Date:new Date(now).toUTCString()}});
        if(state==='pushback') return Response.json({source:'adsb.lol',asOf:now,
          aircraft:[{ident:'SWA443',trackId:'abc123',type:'B738',at:now,lat:30.202-145/110860,
            lon:-97.6625-412/96210,alt:'ground',heading:89,track:89,knots:9}],
          nextRefresh:now+180000},{headers:{Date:new Date(now).toUTCString()}});
        if(state==='turn') return Response.json({source:'Board',gatesOnly:true,keyRefused:true,asOf:now,aircraft:[],
          boardSource:'AUS WebFIDS',stands:[{ident:'SWA2054',type:'B738',gate:'20',from:'DEN',
            at:now-300000,trackId:'abc123',outbound:'SWA443',outboundTo:'TUL',gateSource:'AUS WebFIDS'}],
          nextRefresh:now+180000},{headers:{Date:new Date(now).toUTCString()}});
        const aircraft=state==='empty'?[]:[{ident:'SWA607',type:'B738',boardAdvisory:{from:'DEN',to:'AUS',gate:'20'},at:now,lat:30.203,lon:-97.664,alt:'ground',heading:90,knots:0}];
        return Response.json({source:'adsb.lol',asOf:now,aircraft,nextRefresh:now+180000},{headers:{Date:new Date(now).toUTCString()}});
      }})}};
      const response=await route(new Request(url),env);
      return req.respond({status:response.status,headers:Object.fromEntries(response.headers),body:await response.text()});
    }
    if(!url.href.startsWith(site))return req.abort();
    let path=url.pathname.slice(1);
    if(!path||path.endsWith('/'))path+='index.html';
    try{
      // Exercise the live fallback policy only in this isolated, mocked test.
      let body=await readFile('dist/'+path);
      if(path==='airport/live.js') body=body.toString().replace("const PUBLIC_TRAFFIC='replay'","const PUBLIC_TRAFFIC='auto'");
      return req.respond({contentType:types[extname(path)]||'application/octet-stream',body});
    }catch{return req.abort();}
  });
  const ready=async frame=>{
    await frame.waitForFunction(()=>window.__ready?.ui,{timeout:60000});
    assert.equal(await frame.evaluate(()=>document.querySelector('.ui-mode,[data-auto],[data-sample],[data-depart],a[href*="flights="]')?.outerHTML||null),null);
  };
  const live=async frame=>{
    await ready(frame);
    await frame.waitForFunction(()=>__debug.ui.items.length===1&&__debug.ui.items[0].flight?.ident==='SWA607');
    assert.equal(await frame.$('.traffic-status'),null);
  };
  await page.goto(site,{waitUntil:'domcontentloaded'});
  await page.click('#airport');
  const frame=await (await page.$('#viewer')).contentFrame();
  await live(frame);
  await frame.evaluate(()=>__debug.ui.select(__debug.ui.items[0].id,{snap:true}));
  await frame.waitForSelector('.ui-card .leg',{visible:true,timeout:6000});
  assert.equal(await frame.$eval('.ui-card .leg',e=>e.textContent),'Denver to Austin');
  assert.equal(await frame.$eval('[data-fact="gate"]',e=>e.textContent),'20');
  assert.doesNotMatch(await frame.$eval('.ui-card .where',e=>e.textContent),/Estimated/);
  assert.doesNotMatch(await frame.$eval('.ui-card',e=>e.textContent),/unverified|WebFIDS|adsb.lol|AUS board|Occupancy inferred|Estimated position/i);
  assert.match(await frame.$eval('.ui-about',e=>e.textContent),/AUS flight board/);
  console.log('Open AUS homepage displayed the reported aircraft');
  state='turn';
  await page.goto(site+'airport/?quality=lite&welcome=0',{waitUntil:'domcontentloaded'});
  await ready(page);
  await page.waitForFunction(()=>__debug.ui.items.length===1 && __debug.ui.items[0].flight?.row?.boardGate==='20');
  await page.click('.ui-field');
  await page.click('[data-filter="departure"]');
  const stepReport=()=>page.evaluate(()=>{
    const now=Date.now();Date.now=()=>now+181000;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForSelector('.now [data-ident="SWA123"]',{visible:true,timeout:6000});
  await page.click('.now [data-ident="SWA123"]');
  const before = await page.$eval('[data-fact="at"]', e=>e.textContent);
  delayed=true;
  await stepReport();
  await page.waitForFunction(()=>document.querySelector('[data-fact="gate"]')?.textContent==='12');
  assert.notEqual(await page.$eval('[data-fact="at"]', e=>e.textContent),before);
  assert.match(await page.$eval('[data-act="walk"]', e=>e.textContent),/Walk to Gate 12/);
  await page.click('.ui-card [data-act="walk"]');
  await page.waitForFunction(()=>__debug.walk?.on && __debug.walk.gate==='12');
  await page.click('.ui-field');
  await page.focus('.ui-search input');
  await page.keyboard.type('WN999');
  await page.waitForSelector('.in-list button:disabled',{visible:true,timeout:5000});
  assert.match(await page.$eval('.in-list button:disabled', e=>e.innerText),/Gate not assigned/);
  await page.keyboard.press('Enter');
  assert.ok(await page.evaluate(()=>!__debug.walk.baggage && __debug.walk.gate==='12' && !!document.querySelector('.in-open')));
  await page.keyboard.press('Escape');
  await page.keyboard.press('Escape');
  // Back restores the updated flight card. Airport takes the visitor home.
  await page.evaluate(()=>history.back());
  await page.waitForSelector('.ui-card .x',{visible:true,timeout:5000});
  assert.equal(await page.$eval('[data-fact="gate"]', e=>e.textContent),'12');
  await page.click('.ui-card [data-act="walk"]');
  await page.waitForFunction(()=>__debug.walk?.on && __debug.walk.gate==='12');
  await page.click('.box-views [data-to="air"]');
  await page.waitForFunction(()=>!__debug.walk.on && !document.body.classList.contains('has-card')
    && document.querySelector('.box-views [data-to="air"]').getAttribute('aria-pressed')==='true',{timeout:5000});
  await page.click('.ui-field');
  await page.click('[data-filter="departure"]');
  const departure=await page.waitForSelector('.ui-feed .now [data-plane]',{visible:true,timeout:6000});
  assert.match(await departure.evaluate(el=>el.innerText),/Southwest 443\s+Tulsa[\s\S]*Gate 20 · At the gate/);
  await departure.click();
  await page.waitForSelector('.ui-card .leg',{visible:true,timeout:6000});
  assert.match(await page.$eval('.ui-card',e=>e.innerText),/Southwest 443\s+Austin to Tulsa[\s\S]*Gate 20[\s\S]*Boarding\s+~\d{1,2}:\d{2} [AP]M\s+Departs\s+\d{1,2}:\d{2} [AP]M/i);
  assert.equal(await page.evaluate(()=>__debug.ui.items[0].flight.location),'Gate 20');
  assert.match(await page.$eval('.ui-card .where',e=>e.textContent),/Gate 20.*· Estimated$/);
  assert.doesNotMatch(await page.$eval('.ui-feed-panel',e=>e.textContent),/inferred/i);
  assert.doesNotMatch(await page.$eval('.ui-card',e=>e.textContent),/unverified|WebFIDS|Occupancy inferred|Simulated/i);
  assert.equal(await page.$eval('.traffic-status',e=>e.textContent),'Gates only');
  assert.doesNotMatch(await page.$eval('[data-reported]',e=>e.textContent),/anonymous|ADS-B|key refused/i);
  assert.ok(await page.$eval('.traffic-status',e=>e.getBoundingClientRect().right<=innerWidth));
  assert.equal(await page.evaluate(()=>AUS.gates.find(g=>g.ref==='20').parked?.gate),'20');
  state='estimate';
  await stepReport();
  await page.waitForFunction(()=>__debug.ui.items[0]?.flight.row.boardPath && __debug.ui.items[0].flight.animating);
  assert.equal(await page.$eval('.traffic-status',e=>e.textContent),'Live board');
  assert.equal(await page.evaluate(()=>__debug.ui.items[0].flight.route.codes),'AUS → TUL');
  await page.waitForFunction(()=>/· Estimated$/.test(document.querySelector('.ui-card .where')?.textContent));
  assert.doesNotMatch(await page.$eval('.ui-card',e=>e.textContent),/ mph| kt|pressure altitude/);
  const start=await page.evaluate(()=>{
    const {x,z}=__debug.ui.items[0].motion.pose;
    const t=Date.now(); Date.now=()=>t+3000;
    return [x,z];
  });
  await page.waitForFunction(([x,z])=>Math.hypot(__debug.ui.items[0].motion.pose.x-x,__debug.ui.items[0].motion.pose.z-z)>1,{timeout:10000},start);
  console.log('Board-based taxi motion is labeled and keeps the gate selection');
  state='pushback';
  await stepReport();
  await page.waitForFunction(()=>__debug.ui.items[0]?.flight.ident==='SWA443');
  assert.deepEqual(await page.evaluate(()=>[__debug.ui.items.length,
    __debug.ui.selectedGroup===__debug.ui.items[0].group,
    !!AUS.gates.find(g=>g.ref==='20').parked, AUS.park.length]),[1,true,false,0]);
  assert.match(await page.$eval('.ui-card',e=>e.innerText),/Southwest 443\s+Austin to Tulsa/);
  assert.doesNotMatch(await page.$eval('.ui-card .where',e=>e.textContent),/Estimated|Waiting at Gate/);
  await page.waitForSelector('.ui-card .readings .ui-speed',{visible:true,timeout:6000});
  assert.match(await page.$eval('.ui-card .readings',e=>e.textContent),/On the ground/);
  console.log('Selection followed the departing aircraft across a callsign change and released its gate');
  state='live';
  await stepReport();
  await live(page);
  state='turn';
  await stepReport();
  await page.waitForFunction(()=>document.querySelector('.traffic-status')?.textContent==='Gates only'
    && __debug.ui.items.length===1 && __debug.ui.items[0].flight?.row?.boardGate==='20');
  console.log('Gates only showed a next flight, recovered live positions and returned to gates without mixing fleets');
  state='empty';
  await page.goto(site+'airport/?flights=explore&quality=lite&welcome=0',{waitUntil:'domcontentloaded'});
  await ready(page);
  await page.waitForFunction(()=>document.querySelector('[data-reported]')?.textContent.includes('0 aircraft'));
  assert.equal(await page.evaluate(()=>__debug.ui.items.length),0);
  assert.equal(await page.$('.traffic-status'),null);
  console.log('An empty report stayed live despite the old Explore URL');
  state='down';
  await page.goto(site+'airport/?flights=snapshot&quality=lite&welcome=0',{waitUntil:'domcontentloaded'});
  await ready(page);
  assert.equal(await page.$eval('.traffic-status',e=>e.textContent),'Simulated');
  assert.ok(await page.evaluate(()=>__debug.ui.items.length>1));
  await page.evaluate(()=>__debug.ui.select(__debug.ui.items.find(it=>it.gate).id,{snap:true}));
  assert.match(await page.$eval('.ui-card',e=>e.textContent),/Simulated/);
  assert.ok(await page.$eval('.traffic-status',e=>e.getBoundingClientRect().right<=innerWidth));
  state='live';
  await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded',timeout:45000}),page.evaluate(()=>{
    const now=Date.now();Date.now=()=>now+310000;document.dispatchEvent(new Event('visibilitychange'));
  })]);
  await live(page);
  // Fast-forward one scheduled refresh and the three-minute outage grace period.
  state='down';
  await page.evaluate(()=>{
    const original=setTimeout;
    window.setTimeout=(fn,delay,...args)=>original(fn,delay===180000?500:delay,...args);
    const now=Date.now();Date.now=()=>now+181000;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await page.waitForFunction(()=>document.querySelector('[data-reported]')?.textContent.includes('Last report'));
  await page.waitForSelector('.traffic-status',{timeout:45000});
  await ready(page);
  console.log('An outage after a live report switched to labeled simulation');
  assert.equal(calls.some(url=>url.endsWith('aus-flights')),false);
  assert.deepEqual(errors,[]);
  console.log('Labeled fallback and automatic recovery passed without a switch or private requests');
}finally{await browser.close();}

// Intercept all feeds and advance a fixture clock to
// exercise the live renderer without spending any upstream request budget.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
const published=process.argv.includes('--public'), hosted=published||process.argv.includes('--hosted');
const site=published?'https://openausairport.com/':'https://ace319.github.io/open-aus/';
const url=hosted?new URL('airport/?activity=1&quality=lite&welcome=0',site):
  new URL('/airport/?flights=reports&activity=1&quality=lite&welcome=0',process.argv[2]||'http://127.0.0.1:8795');
if(!hosted && !['localhost','127.0.0.1'].includes(url.hostname)) throw Error('Local test only');
const browser=await puppeteer.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),headless:true,pipe:true,defaultViewport:{width:1360,height:860}});
try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  let calls=0,paid=0,sendAtis;
  const now=Date.parse('2026-12-28T01:36:00Z');
  await page.evaluateOnNewDocument(t=>{window.clock=t; Date.now=()=>window.clock;},now);
  page.on('request',async r=>{
    const u=new URL(r.url());
    if(!u.pathname.startsWith('/api/')){
      if(['data:','blob:'].includes(u.protocol)) return r.continue();
      if(u.origin!==url.origin) return r.abort();
      if(!hosted || published) return r.continue();
      let file='dist/'+u.pathname.slice('/open-aus/'.length);
      if(file.endsWith('/')) file+='index.html';
      const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json'};
      try{return r.respond({contentType:types[extname(file)]||'application/octet-stream',body:await readFile(file)});}
      catch{return r.abort();}
    }
    if(u.pathname==='/api/aus-flights') paid++;
    const headers={'access-control-allow-origin':url.origin};
    const reply=data=>r.respond({status:200,headers,contentType:'application/json',body:JSON.stringify(data)});
    if(u.pathname==='/api/aus-fids'){
      const leg=(number,city,gate='')=>({number,city,gate,at:now,status:'On Time'});
      return reply({asOf:now,nextRefresh:now+600000,
        arrivals:[leg('DL777','Atlanta'),leg('UA100','Houston','19'),leg('AA999','Board only')],
        departures:[leg('F91859','Denver')]});
    }
    if(u.pathname==='/api/aus-atis'){
      sendAtis=()=>reply({asOf:now,arrivals:['36L'],departures:['36R','36L'],nextRefresh:now+600000});
      if(calls>1) return sendAtis();
      return;
    }
    if(u.pathname!=='/api/aus-traffic') return r.respond({status:503,headers,body:'{}'});
    const at=now+[0,15000,915000,1095000][calls++];
    const row=(id,ident,x,z,heading,knots)=>({trackId:id,ident,type:'B738',at,lat:30.202-z/110860,lon:-97.6625+x/96210,
      alt:'ground',heading,track:heading,knots});
    return reply({source:calls===2?'AvioADSB':'adsb.lol',keyRefused:calls===2,
      asOf:at,nextRefresh:at+(calls===2?900000:calls>=3?180000:15000),aircraft:[
      // The second fix trails the animation by about 20 metres on G.
      row('track1','SWA607',calls===1?-610:calls===2?-530:-506,330,89,16),
      row('track2','UAL100',-412,calls===1?76:145,359,calls===1?0:9),
      {...row('track5','SKW5803',-930,-134,87,0),type:'E75L'},
      {...row('track6','SKW3960',-700,-132,87,0),type:'E75L'},
      calls===1 ? {...row('track4','AAL2580',395,2529,87.19,0),at:now-165000}
        : {...row('track4','AAL2580',469,828,358.69,131),alt:125,climb:64},
      {...row('track3','DAL777',-1515,3442,359,135),alt:100,climb:-600},
      ...(calls===4?[{...row('track17','SWA703',504,2501,359,0),track:null}]:[]),
      ...(calls===1?[{...row('track7','FFT1859',478.64475,1485.63486,0,129),type:'A21N',track:358.69,alt:550,climb:64}]:[]),
      {...row('track8','SKW6186',-800,124,87,0),type:'E75L',paintHint:'american'},
      {...row('track9','SKW3293',-625,128,87,0),type:'E75L'},
      {...row('track10','SKW4985',-480,134,87,0),type:'CRJ7'},
      ...(calls===2?[row('track15','SWA321',389,2530,87.19,2.8)]:[]),
      ...(calls>=3?[calls===3?{...row('track12','SWA4889',389,2530,87.19,2.8),track:null}
        :{...row('track12','SWA4889',-1050,-9400,350,230),alt:3900,climb:1200}]:[]),
      {...row('track11','DAL2671',-10267,4414,179.5,227),type:'A320',alt:2700,climb:-512},
      row('track13','AAL427',130,-1200,89,0),
      row('track16','SWA285',-920,420,89,0),
      {...row('track14','UAL9999',-15600,5500,90,310),alt:13500,climb:calls===1?-800:900},
      {...row('track18','SKW3731',-320,135,87,0),type:'E75L'},
      // The fixture clock overlaps AA596's inbound and outbound windows.
      {...row('track21','AAL596',-168,135,87,0),type:'A319',boardLeg:'AUS-DFW'},
      row('track20','SWA381',-240,135,87,0),
      {...row('track22','SKW3678',-80,135,87,0),type:'E75L'},
      {...row('track23','AAY3215',-998,435,87,0),type:'A320'},
      {...row('track19','SKW9915',-866,595,0,11.2),type:'CRJ7',paintHint:'american',track:null},
      {...row('track24','SKW107K',-550,135,87,0),type:'E75L'}
    ]});
  });
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__debug?.ui.items.length===21,{timeout:60000});
  assert.equal(await page.evaluate(()=>__debug.ui.items[6].flight.estimatedDeparture),false);
  await sendAtis();
  await page.waitForFunction(()=>__debug.ui.items[6].flight.estimatedDeparture);
  assert.match(await page.evaluate(()=>__debug.ui.items[6].flight.note),/Liftoff ~.*CT .*in [0-9]+ s/);
  assert.match(await page.evaluate(()=>__debug.ui.items[5].flight.note),/Touchdown ~.*CT/);
  const step=async ms=>{
    await page.evaluate(t=>{window.clock=t;document.dispatchEvent(new Event('visibilitychange'));},now+ms);
  };
  const x=()=>page.evaluate(()=>__debug.ui.items[0].motion.pose.x);
  const flight=idx=>page.evaluate(i=>__debug.ui.items[i].flight,idx);
  const gate19=hosted?/Gate 19\b/:/Gate 19 · estimated/;
  assert.match((await flight(1)).location,gate19);
  assert.match((await flight(5)).location,/Approach 36L/);
  const filter=async key=>{
    await page.click('[data-filter="'+key+'"]');
    return page.$eval('.ui-feed .now',el=>el.innerText);
  };
  assert.equal((await flight(11)).route.codes,'DFW → AUS or AUS → LAX');
  const arrivals=await filter('arrival'), departures=await filter('departure');
  assert.match(arrivals,/DL777/);
  assert.match(arrivals,/AA999 · Board only/);
  assert.doesNotMatch(arrivals,/AAL427|F91859|UAL9999/);
  assert.match(departures,/F91859/);
  assert.doesNotMatch(departures,/AAL427|DL777|UAL9999/);
  assert.match(arrivals,/Gate 19/);
  const moving=await filter('moving');
  assert.match(moving,/SWA607/);
  assert.doesNotMatch(moving,/UAL100|AAL427|UAL9999/);
  assert.ok(await page.$eval('[data-watch-live]',el=>!el.hidden));
  await page.waitForFunction(()=>window.__ready?.ui,{timeout:60000});
  if(process.env.SHOT) await page.screenshot({path:process.env.SHOT+'-activity.jpg',quality:90});
  assert.match(await page.$eval('.ui-gate[title*="Gate 19"]',e=>e.title),/UAL100/);
  for(const [query,ident,city] of [
    ['WN285','SWA285','Burbank (BUR)'],['to Burbank','SWA285','Burbank (BUR)'],
    ['G43215','AAY3215','Provo (PVU)'],['to Provo','AAY3215','Provo (PVU)'],
    ['AA596','AAL596','Dallas-Fort Worth (DFW)'],['to DFW','AAL596','Dallas-Fort Worth (DFW)'],
    ['WN381','SWA381','Chicago Midway (MDW)'],['to Midway','SWA381','Chicago Midway (MDW)']
  ]){
    await page.click('.ui-search input',{clickCount:3});
    await page.keyboard.type(query);
    // More than one flight can serve the same destination.
    const results=await page.$$('.ui-results .ui-row');
    const labels=await Promise.all(results.map(row=>row.evaluate(e=>e.textContent)));
    const index=labels.findIndex(label=>label.includes(ident) && label.includes(city));
    assert.ok(index>=0,query+' returned '+labels.join(', '));
    await results[index].click();
    assert.equal(await page.$eval('.ui-card [data-route]',e=>e.textContent),'Austin (AUS) → '+city);
    await page.click('.ui-card .x');
  }
  for(const query of ['Gate 19','UA 0100']){
    await page.click('.ui-search input',{clickCount:3});
    await page.keyboard.type(query);
    const hit=await page.$eval('.ui-results',e=>e.textContent);
    assert.match(hit,/UAL100/);
    assert.match(hit,gate19);
    assert.doesNotMatch(hit,/No current aircraft/);
    await page.click('.ui-row');
    assert.match(await page.$eval('.ui-card [data-location]',e=>e.textContent),/Gate 19/);
    assert.equal(await page.$('[data-depart]'),null);
    await page.click('.ui-card .x');
  }
  assert.deepEqual(await page.evaluate(()=>__debug.ui.items.filter(i=>i.flight.ident.startsWith('SKW')).map(i=>i.livery)),['united','delta','american','alaska','american','delta','delta','american','delta']);
  for(const [code,brand,ident] of [['DL3772','Delta Connection','SKW107K'],['SKW107K','Delta Connection','SKW107K'],['SKW9915','American Eagle','SKW9915'],['DL3678','Delta Connection','SKW3678'],['DL3731','Delta Connection','SKW3731'],['AA6186','American Eagle','SKW6186'],['OO3293','Alaska Airlines','SKW3293'],['SKW4985','American Eagle','SKW4985']]){
    await page.click('.ui-search input',{clickCount:3});
    await page.keyboard.type(code);
    await page.waitForSelector('.ui-row',{visible:true});
    await page.click('.ui-row');
    const card=await page.$eval('.ui-card',e=>e.innerText);
    assert.match(card,new RegExp(brand,'i'));
    if(ident==='SKW107K') assert.match(card,/Austin \(AUS\) → Jacksonville \(JAX\)/);
    if(code==='SKW9915'){
      if(!hosted) assert.match(card,/Estimated from aircraft paint/);
      else if(published) console.log('Paint attribution on public card:',card.includes('Estimated from aircraft paint'));
      else assert.doesNotMatch(card,/Estimated from aircraft paint/);
      assert.doesNotMatch(card,/AA9915/);
    }
    if(code==='DL3678') assert.match(card,/Palm Springs \(PSP\) → Austin \(AUS\)/);
    if(code==='DL3731') assert.match(card,/Austin \(AUS\) → Indianapolis \(IND\)/);
    assert.ok(card.includes('Operated by SkyWest · '+ident),card);
    await page.click('.ui-card .x');
  }
  await page.click('.ui-search input',{clickCount:3});
  await page.keyboard.type('UA5803');
  await page.waitForSelector('.ui-row',{visible:true});
  await page.click('.ui-row');
  assert.match(await page.$eval('.ui-card',e=>e.innerText),/United Express/i);
  assert.match(await page.$eval('.ui-card',e=>e.innerText),/Operated by SkyWest · SKW5803/);
  await page.click('.ui-card .x');
  await page.evaluate(()=>{window.first=__debug.ui.items[0];__debug.ui.select(first.id);});
  const cockpit='.ui-card [data-act="cockpit"]';
  await page.click(cockpit);
  await page.waitForFunction(()=>__debug.cockpit?.on && __debug.cockpit.item===first);
  await page.keyboard.press('Escape');
  assert.equal(await page.evaluate(()=>__debug.cockpit.on || __debug.ui.selected!==first),false);
  if(!hosted){
    await page.evaluate(()=>document.querySelector('[data-act="seats"]').click());
    await page.type('.ui-seats input','14C');
    assert.match(await page.$eval('[data-seat]',el=>el.textContent),/Seat 14C/);
  }
  const from=await x();
  await step(4000);
  await page.waitForFunction(()=>first.motion.pose.x>-590);
  assert.ok((await x())-from<30);
  if(!hosted){
    await page.evaluate(()=>document.querySelector('[data-act="seats"]').click());
    assert.match(await page.$eval('[data-act="seats"]',e=>e.textContent),/14C/);
  }
  assert.match(await page.$eval('.ui-card',e=>e.innerText),hosted?/Simulated movement/:/Estimated position/);
  await step(12000);
  await page.waitForFunction(()=>__debug.ui.items[6].motion.pose.height>50);
  assert.equal(await page.evaluate(()=>__debug.ui.items[6].motion.pose.phase),'Climbing');
  // The pressure reading is below field elevation. The main wheels should
  // still clear the approach lights at the south end of 36L.
  await step(14400);
  await page.waitForFunction(()=>__debug.ui.items[5].motion.pose.z<2450);
  const threshold=await page.evaluate(()=>{
    const {pose,group,spec}=__debug.ui.items[5].motion,main=spec.gear.at(-1);
    const axle=new __debug.THREE.Vector3(spec.origin-main.s,spec.ground+main.r,0);
    return {z:pose.z,clearance:group.localToWorld(axle).y-main.r};
  });
  assert.ok(Math.abs(threshold.z-2442)<5 && threshold.clearance>15 && threshold.clearance<17,JSON.stringify(threshold));
  await page.waitForFunction(()=>first.motion.pose.x>-540);
  assert.match((await flight(0)).location,/Taxiway G/);
  await step(15000);
  await page.waitForFunction(()=>window.first.flight.source==='AvioADSB');
  assert.equal(await page.evaluate(()=>first===__debug.ui.items[0]),true);
  assert.equal(await page.evaluate(()=>__debug.ui.items[1].gate),null);
  assert.equal(await page.$('.ui-gate.matched[title*="Gate 19 "]'),null);
  assert.match(await page.$eval('.ui-card',e=>e.innerText),/SWA607/);
  assert.equal(await page.$eval(hosted?'[data-feed-credit] a':'[data-card-credit] a',a=>a.hostname),'avioadsb.org');
  const activity=()=>page.$eval('[data-reported]',el=>el.textContent);
  assert.match(await activity(),/Access key refused · Using backup/);
  await page.evaluate(()=>{
    window.jet=__debug.ui.items.find(i=>i.flight.ident==='AAL2580').motion;
    window.queued=__debug.ui.items.find(i=>i.flight.ident==='SWA321').motion;
  });
  assert.match(await page.evaluate(()=>jet.flight.note),/Estimated departure replay/);
  assert.equal(await page.evaluate(()=>queued.group.visible),false);
  // The backup repeats DAL777's earlier coordinates with a new timestamp.
  // Follow the actual model through the correction, flare and touchdown.
  let previousZ=threshold.z, previousX=await x(), previousTime=15000;
  for(const ms of [16000,18000,20000,22000]){
    await step(ms);
    await page.waitForFunction(ms=>__debug.ui.items[5].flight.note.includes('+'+(ms/1000-15)+' s'),{},ms);
    const landing=await page.evaluate(()=>{
      const {group,pose}=__debug.ui.items[5].motion;
      return {z:group.position.z,height:pose.height,phase:pose.phase};
    });
    assert.ok(landing.z<previousZ,JSON.stringify({ms,previousZ,landing}));
    const currentX=await x(), taxiSpeed=(currentX-previousX)*1000/(ms-previousTime);
    assert.ok(taxiSpeed>5 && taxiSpeed<10,JSON.stringify({ms,previousX,currentX,taxiSpeed}));
    previousX=currentX;
    previousTime=ms;
    if(ms===22000) assert.equal(landing.phase,'Landing roll');
    previousZ=landing.z;
  }
  await step(25000);
  await page.waitForFunction(()=>jet.pose.phase==='Taxiing' && jet.pose.x>400);
  assert.ok(await page.evaluate(()=>jet.pose.x<450 && jet.extension===1 && !jet.flight.timing));
  await step(40000);
  await page.waitForFunction(()=>jet.pose.phase==='Lining up' && jet.pose.x>480);
  assert.ok(await page.evaluate(()=>queued.group.visible && jet.pose.x-queued.pose.x>45));
  await step(64000);
  await page.waitForFunction(()=>jet.pose.phase==='Takeoff roll' && jet.pose.speed>20);
  assert.ok(await page.evaluate(()=>jet.extension===1 && jet.rig.root.visible));
  await step(95000);
  await page.waitForFunction(()=>jet.pose.height>60 && jet.pose.phase==='Climbing');
  const climb=await page.evaluate(()=>({
    nose:new __debug.THREE.Vector3(1,0,0).applyQuaternion(jet.group.quaternion).y,
    height:jet.group.position.y, note:jet.flight.note
  }));
  assert.ok(climb.nose>0.15 && climb.height>60);
  assert.match(climb.note,/Estimated departure replay.*ft above field/);
  const taxiX=await x();
  await step(103000);
  await page.waitForFunction(x=>first.motion.pose.x>x+15,{},taxiX);
  assert.match(await page.$eval('.ui-card',e=>e.innerText),hosted?/Simulated movement/:/Simulated taxi/);
  await page.waitForFunction(()=>jet.extension===0);
  assert.equal(await page.evaluate(()=>jet.rig.root.visible),false);
  const delta=()=>page.evaluate(()=>__debug.ui.items.filter(i=>i.flight.ident.startsWith('DAL')).map(i=>
    [i.flight.ident,i.motion.pose.phase,i.motion.extension,Math.round(i.motion.pose.height)]));
  // Check a genuine rollout and the off-axis descent in the same frame.
  assert.deepEqual((await delta())[0],['DAL777','Taxiing',1,0]);
  assert.match((await flight(5)).location,/Taxiway G/);
  await step(210000);
  await page.waitForFunction(()=>jet.flight.note.includes('held'));
  assert.deepEqual((await delta())[0],['DAL777','Estimated stop',1,0]);
  assert.deepEqual((await delta())[1],['DAL2671','Airborne',0,580]);
  await step(915000);
  await page.waitForFunction(()=>window.first.flight.source==='adsb.lol');
  assert.doesNotMatch(await activity(),/refused/i);
  // One fresh ground report. Begin the countdown at the runway edge,
  // finish the roll before the airborne observation and never replay it.
  await page.evaluate(()=>{window.entry=__debug.ui.items.find(i=>i.flight.ident==='SWA4889').motion;});
  assert.equal(await page.evaluate(()=>entry.flight.timing),'');
  assert.match(await page.evaluate(()=>entry.flight.location),/Taxiway B/);
  await step(939000);
  await page.waitForFunction(()=>entry.pose.phase==='Lining up',{timeout:5000});
  assert.match(await page.evaluate(()=>entry.flight.note),/Liftoff ~.*CT .*in [0-9]+ s/);
  assert.match(await page.evaluate(()=>entry.flight.location),/Runway 36R/);
  await step(965000);
  await page.waitForFunction(()=>entry.pose.phase==='Takeoff roll' && entry.pose.speed>20,{timeout:5000});
  await step(995000);
  await page.waitForFunction(()=>entry.pose.height>50 && entry.pose.phase==='Climbing',{timeout:5000});
  assert.equal(await page.evaluate(()=>entry.flight.timing),'');
  assert.equal(calls,3);
  await step(1095000);
  await page.waitForFunction(()=>entry.flight.row.alt===3900,{timeout:5000});
  assert.equal(await page.evaluate(()=>entry.flight.estimatedDeparture),false);
  assert.ok(await page.evaluate(()=>entry.pose.height>50));
  // No new packets. A stopped, lined-up jet rolls, lifts off and keeps
  // climbing right up to the next three-minute refresh.
  await page.evaluate(()=>{window.linedUp=__debug.ui.items.find(i=>i.flight.ident==='SWA703').motion;});
  assert.equal(await page.evaluate(()=>linedUp.pose.phase),'Lining up');
  await step(1105000);
  await page.waitForFunction(()=>linedUp.pose.phase==='Takeoff roll' && linedUp.pose.speed>10,{timeout:5000});
  await step(1145000);
  await page.waitForFunction(()=>linedUp.pose.phase==='Climbing' && linedUp.pose.height>50,{timeout:5000});
  await step(1245000);
  await page.waitForFunction(()=>linedUp.pose.height>900 && linedUp.extension===0,{timeout:5000});
  const high=await page.evaluate(()=>linedUp.pose.height);
  await step(1274000);
  await page.waitForFunction(h=>linedUp.pose.height>h+200 && linedUp.flight.animating,{timeout:5000},high);
  await page.evaluate(()=>document.querySelector('.ui-card .x')?.click());
  await page.setViewport({width:390,height:844});
  if(!await page.$('.ui-feed-panel.open')) await page.click('.ui-feed-btn');
  await page.waitForSelector('.flight-filters',{visible:true});
  assert.doesNotMatch(await filter('departure'),/AAL427|UAL9999/);
  assert.doesNotMatch(await filter('moving'),/AAL427|UAL9999/);
  assert.ok(await page.$eval('.flight-filters',el=>el.scrollWidth<=el.clientWidth &&
    el.getBoundingClientRect().left>=0 && el.getBoundingClientRect().right<=innerWidth));
  if(process.env.SHOT) await page.screenshot({path:process.env.SHOT+'-mobile.jpg',quality:90});
  assert.equal(calls,4);
  assert.equal(paid,0);
  assert.deepEqual(errors,[]);
  console.log('Live tracking passed · gate, approach, taxi, runway-entry countdown, nose rotation, climb, gear retraction, prediction hold, selected aircraft across providers, no paid requests');
}finally{await browser.close();}

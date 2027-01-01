// After npm run build, run without arguments for a busy offline terminal.
// Optional arguments: saved traffic JSON or --neighbors, width, height, --public for Pages assets.
import puppeteer from 'puppeteer-core';
import {readFile} from 'node:fs/promises';
import {extname} from 'node:path';
import {installProbe,visit} from './gate-probe.mjs';
const published=process.argv.includes('--public');
const neighbors=process.argv[2]==='--neighbors';
const path=neighbors?null:process.argv[2];
const site=published?'https://openausairport.com/':'https://ace319.github.io/open-aus/';
const now=Date.now();
// Some pairs are too close for two 737s. Exercise the opposite allocation too.
const gates=neighbors?[2,3,36,4,5,31,34]:Array.from({length:37},(_,i)=>i+1).filter(g=>g!==13);
const report=path?JSON.parse(await readFile(path,'utf8')):{
  source:'Board',gatesOnly:true,aircraft:[],asOf:now,fetched:now,boardSource:'AUS WebFIDS',
  stands:gates.map(g=>({
    gate:String(g),trackId:'test-'+g,ident:'SWA'+(100+g),type:'B738',from:'DEN',
    at:Math.floor(now/60000)*60000-600000,gateSource:'AUS WebFIDS',
    ...(g%2?{outbound:'SWA'+(200+g),outboundTo:'TUL'}:{})
  }))
};
const browser=await puppeteer.launch({...(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),headless:true,pipe:true,
  defaultViewport:{width:Number(process.argv[3])||1280,height:Number(process.argv[4])||720}});
try{
  const page=await browser.newPage();
  page.on('pageerror',e=>console.error(e.message));
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await page.setRequestInterception(true);
  page.on('request',async req=>{
    const url=new URL(req.url());
    if(url.pathname==='/api/aus-traffic') return req.respond({contentType:'application/json',
      headers:{'access-control-allow-origin':new URL(site).origin},
      body:JSON.stringify({...report,nextRefresh:Date.now()+180000})});
    if(!url.href.startsWith(site)) return req.abort();
    if(published) return req.continue();
    let file='dist/'+url.pathname.slice('/open-aus/'.length);
    if(file.endsWith('/')) file+='index.html';
    const types={'.js':'text/javascript','.css':'text/css','.html':'text/html','.json':'application/json','.bin':'application/octet-stream'};
    try{return req.respond({contentType:types[extname(file)]||'application/octet-stream',body:await readFile(file)});}
    catch{return req.abort();}
  });
  await page.goto(site+'airport/?quality=full&welcome=0',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__ready?.detailAfterMs && __debug.ui.items.length,{timeout:90000});
  const info=await page.evaluate(()=>[document.querySelector('.ui-feed-panel')?.textContent.match(/.{0,18}inferred.{0,18}/i)?.[0],document.querySelector('script[src*="desktop.js"]')?.src]);
  console.log(info);
  if(!published && info[0]) throw Error('Inferred notice in Activity');
  const audit=await page.evaluate(()=>{
    const {items}=__debug.ui;
    const gates=items.filter(i=>i.gate);
    const faults=[];
    const input=document.querySelector('.ui-search input');
    function search(q){
      input.value=q;
      input.dispatchEvent(new Event('input',{bubbles:true}));
      return [...document.querySelectorAll('.ui-results .ui-row')].map(el=>el.textContent);
    }
    for(const g of AUS.field.gates){
      const item=gates.find(i=>i.gate===g.ref);
      const connected=AUS.bridgePlan.some(p=>p.ref===g.ref && p.docked);
      if(connected!==!!item?.flight.row.inferredGate) faults.push('bridge '+g.ref);
      for(const q of ['Gate '+g.ref,'Gate 0'+g.ref]){
        const top=search(q)[0]||'';
        if(!top.includes(item?item.flight.ident:'Gate '+g.ref)) faults.push(q+' → '+top);
      }
    }
    for(const i of gates){
      const {ident,row}=i.flight;
      for(const q of [ident,row.outbound,row.outboundTo && 'to '+row.outboundTo].filter(Boolean)){
        if(!search(q).some(t=>t.includes(ident))) faults.push(ident+' not found for '+q);
      }
      const p=i.motion.pose,s=row.stand;
      if(s && Math.hypot(p.x-s.pos[0],p.z-s.pos[2])>0.5) faults.push(ident+' misplaced');
    }
    if(document.querySelector('.ui-feed-panel')?.textContent.includes('Parked aircraft')){
      if(!document.querySelector('.ui-feed-panel.open')) document.querySelector('.ui-feed-btn').click();
      document.querySelector('[data-filter="departure"]')?.click();
      const departures=[...document.querySelectorAll('.ui-feed .now [data-plane]')];
      for(const it of gates.filter(i=>i.flight.row.outbound)){
        const row=departures.find(el=>el.dataset.plane===it.id);
        if(!row?.textContent.includes(it.flight.row.outbound)) faults.push('missing departure '+it.flight.row.outbound);
      }
    }
    search('ZZZ9999');
    if(document.querySelector('.ui-results')?.textContent.includes('ADS-B report') && document.querySelector('.traffic-status')?.textContent==='Gates only') faults.push('wrong source for empty search');
    search('');
    document.querySelector('[aria-label="Close the activity feed"]')?.click();
    return faults;
  });
  console.log('Grounds audit',audit);
  if(!published && audit.length) process.exitCode=1;
  const {occupied}=await page.evaluate(installProbe,true);
  if(!occupied.length) throw Error('No gate occupants');
  if(!path){
    const required=neighbors?[2,3,36]:gates.filter(g=>![2,3,36].includes(g));
    for(const gate of required) if(!occupied.includes('gate-'+gate)) throw Error('Missing gate '+gate);
  }
  const results=[];
  for(const id of occupied){
    const ref=id.slice(5);
    const m=await page.evaluate(visit,{plan:{ref},mode:'overview',live:true});
    const label=await page.$eval('[data-observation]',e=>e.textContent);
    console.log(ref,label,m.blocked,m.marginPx,JSON.stringify(m.covered));
    results.push({ref,label,...m});
  }
  console.log('Gates',results.length,'blocked',results.filter(m=>m.blocked>=10).length,'clipped',results.filter(m=>m.marginPx<0).length);
  if(!published && results.some(m=>!m.samples || m.blocked>=10 || m.marginPx<0 || /Arrived \d+:\d+:/.test(m.label))) process.exitCode=1;
}finally{await browser.close();}

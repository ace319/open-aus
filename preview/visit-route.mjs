// Test the card in a single isolated browser. No fixtures reach the server.
import puppeteer from 'puppeteer-core';
import {readFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
const origin='https://openausairport.com',local=!process.argv.includes('--public');
const browser=await puppeteer.launch({channel:'chrome',pipe:true,args:['--enable-unsafe-swiftshader'],defaultViewport:{width:1200,height:800}});
try{
  const page=await browser.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request',async r=>{
    const url=new URL(r.url());
    if(url.origin!==origin)return r.continue();
    if(url.pathname==='/api/positions'){
      const now=Date.now(),end=Math.floor(now/4000)*4,ident='SWA2610',type='B737';
      const events=[{source:'board',dir:'D',received:end-40,legs:[
        {ident,type,city:'FLL',gate:'21',at:now-510000,arrival:false}
      ]}];
      for(let t=end-32;t<=end;t+=4)events.push({source:'fia',id:'fixture',ident,type,received:t,t,
        lat:30.213506,lon:-97.67669+(end-t)*.000036,alt:'ground',knots:6.8,heading:267.19});
      const stands=[
        {gate:'27',ident:'UAL2270',from:'DEN',type:'B739',at:now-3100000},
        {gate:'31',ident:'UAL4054',from:'IAD',type:'E75L',outbound:'UAL4034',outboundTo:'IAD',at:now-3200000},
        {gate:'2',ident:'KLM667',from:'AMS',type:'B772',outbound:'KLM668',outboundTo:'AMS',at:now-3400000}
      ];
      events[0].legs.push({ident:'UAL4034',city:'IAD',gate:'31',type:'E75L',at:now-300000,trackId:'regional'});
      const turn={ident:'AAL596',type:'A319',gate:'24',city:'DFW',trackId:'roundtrip',actual:true};
      events[0].legs.push({...turn,at:now-480000});
      const points=events.slice(1);
      events.push({source:'board',dir:'A',received:end-40,legs:[{...turn,at:now-2800000}]});
      for(const fix of points)events.push({...fix,ident:'AAL596',type:'A319',id:'roundtrip',lat:30.207});
      for(const fix of points)events.push({...fix,ident:'ASH4034',id:'regional',type:'E75L',lat:30.21});
      return r.respond({contentType:'application/json',body:JSON.stringify({
        now,asOf:now,events,board:{asOf:now,arrivals:[],departures:[],stands},schedule:{interval:8}
      })});
    }
    if(!local)return r.continue();
    const path=url.pathname.replace(/\/$/,'/index.html');
    const mime={js:'text/javascript',mjs:'text/javascript',css:'text/css',html:'text/html',json:'application/json'};
    try{return r.respond({contentType:mime[path.split('.').pop()]||'application/octet-stream',body:await readFile('dist'+path)})}
    catch{return r.respond({status:404})}
  });
  await page.goto(origin+'/airport/',{waitUntil:'domcontentloaded',timeout:60000});
  await page.waitForFunction(()=>window.AUS?.previewHealth?.rendered>0,{timeout:45000});
  await page.waitForFunction(()=>window.AUS.previewHealth.rendered===3&&window.AUS.previewHealth.gates===2);
  const cards=await page.evaluate(()=>{
    const ui=window.__debug.ui,results={};
    for(const item of ui.items.filter(i=>i.flight?.live)){
      ui.select(item.id);
      if(item.flight.ident==='ASH4034'&&!document.querySelector('.ui-card .model')?.textContent.includes('Mesa Airlines · ASH4034'))throw Error('Missing operating airline');
      results[item.flight.ident]=['h2','.leg','[data-fact="gate"]'].map(s=>document.querySelector('.ui-card '+s)?.textContent);
    }
    return results;
  });
  console.log(cards);
  assert.equal(cards.UAL4054,undefined);
  assert.deepEqual(cards.AAL596,['American 596','Austin to Dallas-Fort Worth','24']);
  assert.deepEqual(cards.ASH4034,['United 4034','Austin to Washington','31']);
  assert.deepEqual(cards.UAL2270,['United 2270','Denver to Austin','27']);
  assert.deepEqual(cards.KLM667,['KLM 668','Austin to Amsterdam','2']);
  await page.evaluate(()=>document.querySelector('[data-filter="moving"]').click());
  await page.waitForSelector('button[data-key]');
  await page.evaluate(()=>[...document.querySelectorAll('button[data-key]')].find(b=>b.textContent.includes('2610')).click());
  await page.waitForSelector('.ui-card .leg');
  const result=await page.evaluate(()=>['.leg','[data-fact="gate"]'].map(s=>document.querySelector('.ui-card '+s)?.textContent));
  console.log({local,result,errors});
  assert.deepEqual(result,['Austin to Fort Lauderdale','21']);
  await page.evaluate(()=>document.fonts.ready);
  for(const width of [1200,390,360,320]){
    await page.setViewport({width,height:800});
    const sample=await page.evaluate(()=>{
      const card=document.querySelector('.ui-card'),node=card.querySelector('[data-telemetry]');
      const row=window.__debug.ui.selected.flight.row;
      const sizes=new Set(),starts=new Set(),values=[];
      let overflow=false;
      for(const alt of ['ground',999,1000.983,1234.5,5000,9999.111,10000,12345.123,10001.2,999,550.88]){
        Object.assign(row,{alt,knots:alt==='ground'?6:180});
        window.__debug.ui.track();
        sizes.add(card.offsetHeight);
        starts.add(node.speedParts.alt.getBoundingClientRect().left);
        overflow ||= node.scrollWidth>node.clientWidth+1;
        values.push(node.speedParts.alt.textContent);
      }
      return {width:node.clientWidth,heights:[...sizes],starts:starts.size,overflow,example:values[2]};
    });
    console.log({width,sample});
    assert.ok(sample.width>0 && sample.heights[0]>0);
    assert.equal(sample.heights.length,1);
    assert.equal(sample.starts,1);
    assert.equal(sample.overflow,false);
    assert.doesNotMatch(sample.example,/\d\.\d/);
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}

// Run after npm run build. Capture each actual terminal gate selection offline.
import {server} from './visitor-server.mjs';
import {mkdir,writeFile} from 'node:fs/promises';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const out='.wrangler/'+(process.argv[2]||'gate-views');
await mkdir(out,{recursive:true});
const errors=[], rows=[];
let browser;
try {
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+server.address().port;
  const chrome=process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'};
  browser=await puppeteer.launch({...chrome,headless:true,pipe:true,defaultViewport:{width:1360,height:800}});
  const page=await browser.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request',r=>r.url().startsWith(origin+'/')&&!r.url().startsWith(origin+'/api/')?r.continue():r.abort());
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await page.goto(origin+'/airport/?flights=explore&traffic=0&welcome=0&arrival=0');
  await page.waitForSelector('.ui-inside',{visible:true,timeout:60000});
  await page.click('.ui-inside');
  await page.waitForSelector('.walk-map',{visible:true,timeout:60000});
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.walk-fade')).opacity==='0');
  const sheet=await browser.newPage();
  await sheet.setViewport({width:1200,height:1120});
  await page.bringToFront();
  let cards='';
  for(let i=1;i<=37;i++){
    const ref=String(i);
    console.log('Visiting',ref);
    await page.select('.walk-go select',ref);
    await page.waitForFunction(ref=>document.querySelector('.walk-map [aria-current]')?.dataset.ref===ref &&
      getComputedStyle(document.querySelector('.walk-fade')).opacity==='0' &&
      !document.querySelector('.walk-fade').classList.contains('on'),{timeout:9000},ref);
    const info=await page.evaluate(ref=>{
      const {camera,controls,ui}=window.__debug;
      return {ref,where:document.querySelector('[data-where]').textContent,plane:ui.inside.planeAt(ref),
        eye:camera.position.toArray(),target:controls.target.toArray(),fov:camera.fov};
    },ref);
    assert.equal(info.where,'Gate '+ref);
    rows.push(info);
    const img=Buffer.from(await page.screenshot({path:out+'/'+i+'.jpg',quality:88})).toString('base64');
    if (ref!=='13') {
      for (const label of ['Window view','Gate desk']) {
        await page.click('.walk-desk');
        await page.waitForFunction(label=>document.querySelector('.walk-desk').textContent===label &&
          getComputedStyle(document.querySelector('.walk-fade')).opacity==='0' &&
          !document.querySelector('.walk-fade').classList.contains('on'),{timeout:8000},label);
        if (label==='Window view') await page.screenshot({path:out+'/desk-'+i+'.jpg',quality:82});
        assert.equal(await page.$eval('[data-where]',el=>el.textContent),info.where);
      }
      const back=await page.evaluate(()=>window.__debug.camera.position.toArray());
      assert.deepEqual(back,info.eye,'Return to window at Gate '+ref);
    }
    cards+='<div>Gate '+ref+' · '+(info.plane?'Aircraft':i===13?'Entrance':'Empty')+'<img width="400" src="data:image/jpeg;base64,'+img+'"></div>';
    if(i%12===0 || i===37){
      await sheet.setContent('<style>body{margin:0;display:grid;align-content:start;grid-template-columns:repeat(3,400px);font: bold 16px/24px Arial;background:#182132;color:white}img{display:block}</style>'+cards);
      await sheet.screenshot({path:out+'/sheet'+Math.ceil(i/12)+'.jpg',quality:93,clip:{x:0,y:0,width:1200,height:i===37?260:1040}});
      await page.bringToFront();
      cards='';
      console.log('Captured through Gate',i);
    }
  }
  await writeFile(out+'/views.json',JSON.stringify(rows,null,2));
  assert.deepEqual(errors,[]);
  await galleryFor(rows);
} finally {await browser?.close();server.close();}

async function galleryFor(rows) {
  const gallery=rows.map(({ref,plane})=>`<article><a href="${ref}.jpg">Gate ${ref} · ${plane?'Aircraft':ref==='13'?'Lower level':'Empty stand'}<img src="${ref}.jpg" alt="View at Gate ${ref}"></a>${ref==="13"?"":`<a href="desk-${ref}.jpg">Gate desk ↗</a>`}</article>`).join('');
  await writeFile(out+'/index.html',`<!doctype html><meta charset="utf-8"><title>Open AUS gate views</title>
    <style>body{background:#182132;color:white;font:16px system-ui;margin:3%}main{display:grid;gap:24px;grid-template-columns:repeat(auto-fit,minmax(min(100%,390px),1fr))}img{width:100%;display:block;margin:8px 0}a{color:white;text-decoration:none}a:hover{color:#ffab82}</style>
    <h1>Open AUS · Terminal views</h1><p>Explore mode · 1360 × 800 · Select a gate to open its full screenshot.</p><main>${gallery}</main>`);
}

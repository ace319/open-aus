// Capture a reproducible model view without external traffic or photo data.
import {server} from './visitor-server.mjs';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const [output,...args]=process.argv.slice(2);
const pose=args.map(Number);
assert.ok(output?.endsWith('.jpg') && pose.length===5 && pose.every(Number.isFinite),
  'Usage: node tools/render-observation.mjs output.jpg eyeX eyeZ targetX targetZ targetHeight');
const errors=[];
let browser;
try {
  await new Promise(r=>server.listen(0,'127.0.0.1',r));
  const origin='http://127.0.0.1:'+server.address().port;
  const chrome=process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'};
  browser=await puppeteer.launch({...chrome,headless:true,pipe:true,defaultViewport:{width:1080,height:640}});
  const page=await browser.newPage();
  page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request',r=>r.url().startsWith(origin+'/')&&!r.url().startsWith(origin+'/api/')?r.continue():r.abort());
  await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
  await page.evaluateOnNewDocument(()=>{
    const fixed=Date.UTC(2026,11,27,18);
    Date.now=()=>fixed;
    let seed=533;
    Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  });
  await page.goto(origin+'/airport/?flights=explore&traffic=0&welcome=0&arrival=0');
  await page.waitForSelector('.ui-inside',{visible:true,timeout:60000});
  await page.click('.ui-inside');
  await page.waitForSelector('.walk-map',{visible:true,timeout:60000});
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.walk-fade')).opacity==='0');
  const info=await page.evaluate(([x,z,tx,tz,h])=>{
    const {walk}=window.__debug;
    walk.place(x,z,[tx,tz,h]);
    walk.update(0);
    walk.nudge();
    return {x:walk.at.x,z:walk.at.z,atlas:walk.model.used};
  },pose);
  console.log(info);
  if(Math.hypot(info.x-pose[0],info.z-pose[1])>=1){
    throw Object.assign(Error('Camera snapped too far from the requested viewpoint'),{code:'POSE'});
  }
  assert.ok(info.atlas<=3072,'Sign atlas overflow');
  await page.addStyleTag({content:'.walk-how,.walk-title,.walk-options,.walk-map,.walk-hint,.walk-help,.walk-where,.walk-level,.walk-out,.walk-go,.walk-tools {visibility:hidden!important}'});
  await new Promise(resolve=>setTimeout(resolve,900));
  assert.deepEqual(errors,[]);
  await page.screenshot({path:output,quality:90});
} catch(error) {
  if(error.code!=='POSE') throw error;
  console.error(error.message);
  process.exitCode=42;
} finally {
  await browser?.close();
  server.close();
}

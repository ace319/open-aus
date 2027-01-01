import puppeteer from 'puppeteer-core';
import {origin as privateOrigin,session} from './access.mjs';
const production=process.argv.includes('--public');
const origin=production?'https://openausairport.com':privateOrigin;
import {setTimeout as wait} from 'node:timers/promises';
const browser=await puppeteer.launch({channel:'chrome',pipe:true,args:['--enable-unsafe-swiftshader'],defaultViewport:{width:1200,height:800}});
try{
 const page=await browser.newPage();
 let fail=false,errors=0,blocked=0;
 page.on('pageerror',e=>{if(++errors<4)console.log('browser',e.stack.split("\n").slice(0,4).join(" ").slice(0,350))});
 page.on('response',r=>{if(r.status()>=400&&r.url().startsWith(origin)&&!fail)console.log(r.status(),new URL(r.url()).pathname.slice(0,70))});
 await page.setRequestInterception(true);
 page.on('request',r=>{
   if(fail&&r.url()===origin+'/api/positions'){blocked++;return r.respond({status:503,body:''})}
   return r.continue();
 });
 if(!production){
 await page.goto(origin+'/unlock');
 const login=await page.evaluate(async token=>(await fetch('/unlock',{method:'POST',headers:{'X-Preview':token}})).status,session());
 if(login!==204)throw Error('No session');
 }
 await page.goto(origin+'/airport/',{waitUntil:'domcontentloaded',timeout:90000});
 async function movement(){
   await page.evaluate(()=>{window.robotPositions=new Map(window.__debug.groups.aircraft.children.map(o=>[o,o.position.clone()]))});
   await wait(4200);
   const count=await page.evaluate(()=>window.__debug.groups.aircraft.children.filter(o=>o.visible&&window.robotPositions.get(o)?.distanceTo(o.position)>2).length);
   console.log({movedOverTwoMetres:count});
   if(!count)process.exitCode=1;
 }
 const report=async()=>console.log(await page.evaluate(()=>({
   replay:window.AUS?.live?.replay,health:window.AUS?.previewHealth,
   selected:!!window.__debug?.ui.selected?.flight,
   playing:window.__debug?.traffic.playing,
   badge:document.querySelector('.ui-source')?.textContent,
   planes:window.__debug?.groups.aircraft.children.length,
   rows:document.querySelectorAll('button[data-key]').length
 })));
 const live=()=>page.waitForFunction(()=>window.AUS?.previewHealth?.rendered>0,{timeout:65000});
 await wait(6500);await report();
 await live();
 await page.evaluate(()=>document.querySelector('[data-filter="moving"]')?.click());
 await wait(2500);
 await page.evaluate(()=>document.querySelector('button[data-key]')?.click());
 await wait(6000);await movement();await report();
 fail=true;
 await page.waitForFunction(()=>window.AUS?.live?.replay&&window.__debug?.groups.aircraft.children.length>0,{timeout:75000});
 await wait(3000);await movement();await report();
 fail=false;
 await live();await wait(4500);await movement();await report();
 console.log({errors,blocked});
 if(errors||!blocked)process.exitCode=1;
}finally{await browser.close()}

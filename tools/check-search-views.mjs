// Check direct entries with the local replay. No calls to the live feeds.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const origin=new URL(process.argv[2]);
assert.equal(origin.hostname,'127.0.0.1');
const browser=await puppeteer.launch({...(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'}),headless:true,pipe:true});
try {
  for(const [width,height] of [[1280,720],[390,844]]) {
    for(const path of ['/terminal-map/','/runways/','/plane/']) {
      const page=await browser.newPage();
      const errors=[];
      try {
        await page.setViewport({width,height,isMobile:width<500,hasTouch:width<500});
        await page.emulateMediaFeatures([{name:'prefers-reduced-motion',value:'reduce'}]);
        page.on('console',msg=>{if(/Painting on main thread/.test(msg.text())) errors.push('Paint worker fallback')});
        page.on('pageerror',e=>errors.push(e.message));
        page.on('response',r=>{if(r.status()>=400 && r.url().startsWith(origin.origin)) errors.push(r.status()+' '+r.url())});
        const session=await page.createCDPSession();
        await session.send('Network.enable');
        await session.send('Network.setBlockedURLs',{urls:['*://*/api/*','https://*']});
        await page.goto(new URL(path,origin).href,{waitUntil:'domcontentloaded'});
        await page.waitForFunction(path=>{
          if(path==='/plane/') return window.__ready?.view==='all' && !document.querySelector('#many').hidden;
          const debug=window.__debug;
          return path==='/terminal-map/' ? debug?.walk?.on : debug?.ui?.finder?.runways;
        },{timeout:75000},path);
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
        console.log(width,path,'opened');
      } catch (e) {
        errors.push(e.message);
      } finally {
        if(errors.length) { console.error(width,path,[...new Set(errors)].slice(0,8)); process.exitCode=1; }
        await page.close();
      }
    }
  }
} finally { await browser.close(); }

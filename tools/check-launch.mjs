// The homepage links, the desktop city and a touch-sized live flight. No upstream requests.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const site=new URL(process.argv[2]||'http://127.0.0.1:8795');
if(!['localhost','127.0.0.1'].includes(site.hostname)) throw Error('Use a local preview');
const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,pipe:true,defaultViewport:{width:1280,height:800}});
try{
  const page=await browser.newPage(), errors=[], files=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',e=>{if(e.type()==='error' && /shader|failed in|TypeError/i.test(e.text())) errors.push(e.text().slice(0,240))});
  await page.setRequestInterception(true);
  page.on('request',r=>{
    const u=new URL(r.url());
    if(['blob:','data:'].includes(u.protocol))return r.continue();
    if(u.origin!==site.origin)return r.abort();
    files.push(u.pathname);
    if(u.pathname==='/api/aus-traffic'){
      const now=Date.now();
      const aircraft=[{ident:'FFT123',type:'A21N',lat:30.201,lon:-97.664,alt:'ground',knots:0,heading:90,at:now}];
      return r.respond({status:200,contentType:'application/json',body:JSON.stringify({aircraft,source:'adsb.lol',asOf:now,nextRefresh:now+180000})});
    }
    if(u.pathname.startsWith('/api/'))return r.respond({status:503,body:'{}'});
    return r.continue();
  });
  async function open(query){
    await page.goto(new URL('/airport/?welcome=0&'+query,site).href,{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__ready?.ui,{timeout:90000});
  }
  await page.goto(site.href,{waitUntil:'domcontentloaded'});
  assert.equal(await page.$eval('#airport',a=>new URL(a.href).pathname),'/airport/');
  assert.equal(await page.$eval('#find',a=>new URL(a.href).search),'?place=flight');
  assert.equal((await page.$$('.stop')).length,4);
  await page.setViewport({width:390,height:844});
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  console.log('Open AUS · airport links and mobile width passed');
  // Leave the homepage first. It may still be asking for its own clips.
  await page.goto('about:blank');
  await page.setViewport({width:1280,height:800});
  files.length=0;
  await open('flights=explore&quality=full&traffic=0&view=downtown');
  const scene=await page.evaluate(()=>({pieces:__ready.pieces,full:!__ready.lite&&!__ready.software,
    sunset:AUS.LOOK===AUS.LOOKS.d,skyline:!!__debug.groups.horizon?.getObjectByName('skyline')}));
  console.log('Desktop',scene);
  assert.ok(scene.full && scene.sunset && scene.skyline);
  assert.ok(Object.values(scene.pieces).every(v=>v==='ok'));
  assert.ok(!files.some(f=>f.endsWith('.mp4')));
  await page.type('.ui-search input','security');
  await page.waitForFunction(()=>[...document.querySelectorAll('.ui-row')].filter(r=>/Security checkpoint/i.test(r.innerText)).length===4);
  await page.click('.ui-row');
  await page.waitForSelector('.ui-card .lanes',{visible:true});
  await page.click('.ui-card .x');
  // Switching to touch emulation can reload the previous full-quality URL.
  await page.goto('about:blank');
  await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true,deviceScaleFactor:2});
  files.length=0;
  await open('flights=reports');
  await page.waitForFunction(()=>window.__debug.scene.getObjectByName('aircraft shadow'));
  assert.ok(await page.evaluate(()=>__ready.lite && !__ready.software && __debug.renderer.shadowMap.enabled));
  assert.deepEqual(files.filter(f=>f.includes('/cars/') || f.endsWith('/horizon.js')),[]);
  await page.evaluate(()=>__debug.ui.select(__debug.ui.items[0].id));
  await page.click('[data-act="seats"]');
  await page.waitForSelector('.ui-seats input',{visible:true});
  await page.type('.ui-seats input','39A');
  assert.match(await page.$eval('[data-seat]',e=>e.textContent),/Seat 39A/);
  assert.doesNotMatch(await page.$eval('.ui-seats',e=>e.innerText),/First class/);
  assert.ok(!files.includes('/api/aus-flights'));
  assert.deepEqual(errors,[]);
  console.log('City, security, touch layout, live shadows and Frontier seating passed');
}finally{await browser.close()}

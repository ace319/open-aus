import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const url=new URL('/plane/?type=b738&livery=new-mexico&view=side&quality=lite',process.argv[2]||'http://127.0.0.1:8796');
if(!['127.0.0.1','localhost'].includes(url.hostname)) throw Error('Local only');
const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,pipe:true,defaultViewport:{width:1160,height:720}});
try {
  const page=await browser.newPage(), errors=[];
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message);});
  await page.setRequestInterception(true);
  page.on('request',r=>r.url().startsWith(url.origin+'/') && !r.url().includes('/api/') ? r.continue():r.abort());
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__ready,{timeout:45000});
  const options=await page.$$eval('#special option',os=>os.slice(1).map(o=>o.value));
  assert.equal(options.length,34);
  assert.ok(options.includes('a320/blue-finest'));
  for(const option of options){
    await page.select('#special',option);
    const [type,key]=option.split('/');
    await page.evaluate(()=>new Promise(ok=>requestAnimationFrame(()=>requestAnimationFrame(()=>ok()))));
    assert.equal(await page.$eval('#type',el=>el.value),type);
    assert.equal(await page.$eval('#which',el=>el.textContent),await page.evaluate(([t,k])=>FLEET[t].liveries[k].label,[type,key]));
    if(process.env.SHOT) await page.screenshot({path:process.env.SHOT+'-'+key+'.jpg',quality:88});
  }
  await page.setViewport({width:390,height:844});
  await page.select('#special','b738/new-mexico');
  assert.equal(await page.$eval('#which',n=>n.textContent),'New Mexico One');
  await page.waitForFunction(()=>document.querySelector('#special').getBoundingClientRect().top >
    document.querySelector('#type').getBoundingClientRect().bottom);
  if(process.env.SHOT) await page.screenshot({path:process.env.SHOT+'-special-mobile.jpg'});
  await page.setViewport({width:1360,height:860});
  const airport=new URL('/airport/?flights=explore&pick=gate-15&quality=lite&traffic=0&welcome=0',url);
  await page.goto(airport.href,{waitUntil:'domcontentloaded'});
  await page.waitForSelector('.ui-card [data-act="cockpit"]',{visible:true,timeout:60000});
  assert.match(await page.$eval('.ui-card',n=>n.innerText),/New Mexico One/);
  await new Promise(resolve=>setTimeout(resolve,2400));
  if(process.env.SHOT) await page.screenshot({path:process.env.SHOT+'-gate15.jpg',quality:92});
  assert.deepEqual(errors,[]);
  console.log('Rendered',options.length,'special liveries');
}finally{await browser.close()}

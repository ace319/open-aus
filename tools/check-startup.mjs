import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
// Default to a taxiing aircraft so the startup check cannot spend a feed quota.
// Set LIVE_TRAFFIC=1 to exercise a local preview with a current traffic feed.
const fixture=process.env.LIVE_TRAFFIC!=='1';
const runs=Number(process.argv[3]||5), timings=[];
// Optional fourth argument is the dwell time on the homepage before clicking Explore (ms).
const dwell=Number(process.argv[4]), splash=Number.isFinite(dwell);
const url=new URL(splash?'/':'/airport/',process.argv[2]||'http://127.0.0.1:8797');
assert(['localhost','127.0.0.1'].includes(url.hostname));
for(let i=0;i<runs;i++){
  const browser=await puppeteer.launch({headless:true,pipe:true,executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    defaultViewport:{width:1366,height:768,deviceScaleFactor:2}});
  try {
    const page=(await browser.pages())[0],errors=[];
    if(process.env.MBPS) {
      const cdp=await page.createCDPSession();
      await cdp.send('Network.enable');
      const throughput=Number(process.env.MBPS)*125000;
      await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:30,
        downloadThroughput:throughput,uploadThroughput:throughput});
    }
    page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)});
    page.on('console',msg=>{if (['warn','error'].includes(msg.type()) && !msg.text().includes('503') && !msg.text().startsWith('THREE.BufferGeometry')) console.log(msg.text().slice(0,140))});
    await page.setRequestInterception(true);
    page.on('request',r=>{
      if(r.url()===url.origin+'/api/aus-traffic'){
        if(!fixture) return r.continue();
        const at=Date.now();
        const aircraft=[{trackId:'one',at,ident:'SWA607',type:'B738',lat:30.202-330/110860,
          lon:-97.6625-610/96210,alt:'ground',knots:16,heading:89,track:89}];
        return r.respond({status:200,contentType:'application/json',body:JSON.stringify({
          source:'adsb.lol',asOf:at,nextRefresh:at+180000,aircraft
        })});
      }
      if(r.url().startsWith(url.origin+'/')&&!r.url().includes('/api/')) return r.continue();
      return r.respond({status:503,body:''});
    });
    await page.setCacheEnabled(false);
    const traffic=page.waitForResponse(r=>r.url()===url.origin+'/api/aus-traffic');
    let viewer=page, start=0;
    const loaded=page.goto(url.href,{waitUntil:'domcontentloaded',timeout:60000});
    if(splash){
      const button=await page.waitForSelector('#airport',{visible:true});
      const box=await button.boundingBox();
      await page.evaluate(()=>{
        document.addEventListener('pointerdown',e=>{
          window.pressed=performance.timeOrigin+e.timeStamp;
          function check(){
            const frame=document.getElementById('viewer');
            if(frame && !frame.inert && frame.contentWindow.performance.getEntriesByName('aus-interactive').length &&
               document.elementFromPoint(innerWidth/2,innerHeight/2)===frame){
              requestAnimationFrame(()=>{window.viewMs=Math.round(performance.timeOrigin+performance.now()-pressed);});
            }else requestAnimationFrame(check);
          }
          requestAnimationFrame(check);
        },{once:true});
      });
      if(dwell) await new Promise(resolve=>setTimeout(resolve,dwell));
      await page.mouse.click(box.x+box.width/2,box.y+box.height/2);
      start=await page.evaluate(()=>window.pressed);
      console.log('Splash click at', await page.evaluate(()=>Math.round(window.pressed-performance.timeOrigin)), 'ms');
      assert(start && new URL(page.url()).pathname==='/airport/');
      viewer=await page.waitForFrame(f=>f.parentFrame()===page.mainFrame() && f.url()===url.origin+'/airport/');
    }
    const response=await traffic;
    console.log('Traffic response',Math.round(response.timing()?.receiveHeadersEnd ?? -1),'ms after request');
    assert.equal(response.status(),200);
    const report=await response.json();
    assert(report.aircraft?.length && report.nextRefresh>Date.now(),'Need a current report with aircraft, got '+report.aircraft?.length+' with '+(report.nextRefresh-Date.now())+'ms remaining');
    const ident=report.aircraft[0].ident;
    await viewer.waitForSelector('.ui-search input',{visible:true,timeout:12000});

    await viewer.focus('.ui-search input');
    await page.keyboard.sendCharacter(ident);
    await viewer.waitForSelector('.ui-search .ui-row',{visible:true,timeout:3000});
    await page.keyboard.press('Enter');
    await viewer.waitForSelector('.ui-card [data-observation]',{visible:true,timeout:3000});
    const selected=await viewer.evaluate(async start=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      window.firstCard=document.querySelector('.ui-card');
      const bounds=firstCard.querySelector('[data-observation]').getBoundingClientRect();
      if(!firstCard.contains(document.elementFromPoint(bounds.x+5,bounds.y+5))) throw Error('Card obscured');
      if(!firstCard.querySelector('[data-telemetry]').textContent) throw Error('Missing telemetry');
      return {time:Math.round(performance.now()+(start?performance.timeOrigin-start:0)),card:document.querySelector('.ui-card .status b').innerText,upgrading:!window.__ready};
    },start);
    console.log('Aircraft card',selected.time,selected.card.split('\n')[0]);
    assert.equal(selected.card.trim(),ident); timings.push(selected.time); if(!splash) assert(selected.upgrading);
    assert.deepEqual(errors,[]);
    await loaded;
    await viewer.waitForFunction(()=>window.__debug?.ui?.selectedGroup,{timeout:10000});
    assert(await viewer.evaluate(()=>{
      window.firstSelection=__debug.ui.selectedGroup;
      return firstCard===document.querySelector('.ui-card') && firstCard.offsetWidth>0;
    }));
    assert.equal(await viewer.$eval('.ui-card .status b',el=>el.innerText.trim()),ident);
    if(splash){
      await page.waitForFunction(()=>Number.isFinite(window.viewMs));
      console.log('Explore to 3D (ms)',await page.evaluate(()=>window.viewMs));
      assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').some(r=>r.name.includes('/docs/images/'))),false);
    }
    if(i+1<runs) continue;
    await viewer.waitForFunction(()=>window.__ready?.ui,{timeout:90000});
    const metrics=await viewer.evaluate(()=>({ready:__ready.readyAfterMs,marks:performance.getEntriesByType('mark').filter(m=>m.name.startsWith('aus-')).map(m=>[m.name,Math.round(m.startTime)]),software:__ready.software,pieces:__ready.pieces,position:__debug.camera.position.toArray()}));
    console.log(metrics.marks,metrics.pieces);
    assert(await viewer.evaluate(()=>firstSelection && firstSelection===__debug.ui.selectedGroup && firstSelection.parent!==null));
    if(fixture) assert(await viewer.evaluate(()=>{
      const plane=__debug.ui.items[0].motion;
      return plane.rig.root.visible && plane.rig.root.parent===firstSelection;
    }),'The full model must keep the moving landing gear');
    for(const [name,status] of Object.entries(metrics.pieces)) if(name!=='horizon') assert.equal(status,'ok',name);
    console.log('Detailed view',await viewer.evaluate(()=>__ready.detailAfterMs));
    assert.equal(metrics.pieces.ground,'ok');
    assert.equal(metrics.pieces.markings,'ok');
    for(const key of ['markings','ground']) assert(metrics.marks.some(([m])=>m==='aus-painted-'+key));
    await viewer.waitForFunction(()=>__ready.pieces.horizon!=='loading',{timeout:90000});
    console.log('Landscape',await viewer.evaluate(()=>__ready.landscapeAfterMs));
    assert(await viewer.evaluate(()=>__ready.pieces.horizon==='ok' && firstSelection===__debug.ui.selectedGroup && firstSelection.parent!==null));
    assert.equal(await viewer.$eval('.ui-card .status b',el=>el.innerText.trim()),ident);
    assert(!await viewer.$('.ui-welcome'));
    assert(await viewer.evaluate(()=>firstCard.offsetWidth>0 && firstCard.isConnected));
    assert.deepEqual(errors,[]);
    if(splash){
      await page.goBack();
      await page.waitForSelector('#airport',{visible:true});
      assert.equal(new URL(page.url()).pathname,'/');
    }
  }finally{await browser.close()}
}
console.log('Cold loads (ms)',timings);
assert(timings.filter(t=>t<1000).length>=Math.ceil(.8*runs));

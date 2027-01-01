// npm ci && npm run build && node tools/check-evidence.mjs
// Isolated Workers runtime. Mock only Turnstile and block external traffic.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {randomUUID,randomBytes,createHash} from 'node:crypto';
import {Miniflare,convertV4MiniflareOptions} from 'miniflare';
import {build} from 'esbuild';
import {permission} from '../evidence/catalog.js';
import puppeteer from 'puppeteer-core';
import {desk} from './review-desk.mjs';

const key=randomUUID();
const ace=randomBytes(32).toString('base64url');
const fingerprint=createHash('sha256').update(ace).digest('hex');
const bundle=await build({entryPoints:['worker/index.mjs'],bundle:true,format:'esm',external:['cloudflare:*'],write:false});
const options=convertV4MiniflareOptions({
  host:'127.0.0.1',port:0,modules:true,script:bundle.outputFiles[0].text,compatibilityDate:'2026-06-01',
  assets:{directory:'dist',binding:'ASSETS',run_worker_first:['/api/*']},
  d1Databases:['EVIDENCE_DB'],r2Buckets:['EVIDENCE_PHOTOS'],
  bindings:{EVIDENCE_REVIEW_KEY:key,ACE_REVIEW_SHA256:fingerprint,EVIDENCE_SITE_KEY:'test',EVIDENCE_TURNSTILE_SECRET:'test'},
  outboundService:async request=>{
    assert.equal(request.url,'https://challenges.cloudflare.com/turnstile/v0/siteverify');
    const data=await request.text();
    return Response.json({success:new URLSearchParams(data).get('response')==='ok',hostname:'127.0.0.1',action:'evidence'});
  }
});
options.workers[0].config.assets.hasUserWorker=true;
const mf=new Miniflare(options);
let browser, local;
try {
  const {origin}=await mf.ready;
  local=desk(undefined,(url,opts)=>fetch(url.replace('https://openausairport.com',origin),opts));
  await new Promise(resolve=>local.listen(0,'127.0.0.1',resolve));
  const localURL='http://127.0.0.1:'+local.address().port;
  for (const path of ['/review/', '/evidence/review/', '/evidence/review.js']) {
    assert.equal((await fetch(origin+path)).status,404,path+' must be local only');
  }
  const db=await mf.getD1Database('EVIDENCE_DB');
  const sql=await readFile('worker/evidence-migrations/0001_evidence.sql','utf8');
  for (const statement of sql.split(/;\r?\n/)) if (statement.trim()) await db.prepare(statement).run();
  const bucket=await mf.getR2Bucket('EVIDENCE_PHOTOS');
  const api=origin+'/api/evidence';
  const headers={Authorization:'Bearer '+key};
  const denied=await fetch(api+'/library'); assert.equal(denied.status,401,(await denied.text()).slice(0,600));
  for (const bad of [fingerprint,randomBytes(32).toString('base64url')]) {
    assert.equal((await fetch(api+'/library',{headers:{Authorization:'Bearer '+bad}})).status,401);
  }
  const correction={kind:'Correction',area:'Gate 18',subject:'Gate signage',claim:'Different sign color',
    permission:permission.Correction,dates:[],source:'https://example.org/detail'};
  const submit=(record,token='ok',site=origin)=>{
    const body=new FormData();
    body.set('record',JSON.stringify(record));
    body.set('token',token);
    return fetch(api,{method:'POST',headers:{Origin:site},body});
  };
  assert.equal((await submit(correction,'bad')).status,403);
  assert.equal((await submit(correction,'ok','https://example.com')).status,403);
  assert.equal((await submit({...correction,permission:''})).status,400);
  assert.equal((await submit({...correction,source:'file:///private'})).status,400);
  assert.equal((await submit(correction)).status,201);

  browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || (process.platform==='win32'
    ? 'C:/Program Files/Google/Chrome/Application/chrome.exe':'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'),headless:true,pipe:true});
  const page=await browser.newPage();
  const submissionId=()=>page.waitForResponse(r=>r.url()===origin+'/api/evidence' &&
    r.request().method()==='POST' && r.ok()).then(r=>r.json()).then(data=>data.id);
  const errors=[];
  page.on('pageerror',err=>errors.push(err.message));
  page.on('response',r=>{if (r.status()>=400 && !r.url().endsWith('favicon.ico')) errors.push(r.url());});
  page.setDefaultTimeout(8000);
  await page.setRequestInterception(true);
  let holdUpload;
  page.on('request',req=>{
    if (holdUpload && req.url()===api && req.method()==='POST') return holdUpload(req);
    if (req.url().startsWith(origin+'/api/aus-')) return req.respond({status:204});
    if (req.url().startsWith('https://challenges.cloudflare.com/turnstile/')) return req.respond({
      contentType:'application/javascript',body:"window.turnstile={render:(node,options)=>{options.callback('ok');return options},reset:options=>options.callback('ok')}"});
    if (req.url().startsWith(origin+'/') || req.url().startsWith(localURL+'/') || /^(blob:|data:)/.test(req.url())) return req.continue();
    return req.abort();
  });
  await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
  await page.goto(origin+'/evidence/#area=Gate+18&view=1,2,3,4,5,6');
  await page.waitForSelector('#submission',{visible:true});
  assert.equal(await page.$$eval('input[type=checkbox],select',els=>els.length),0);
  assert.match(await page.$eval('#context',el=>el.textContent),/Gate 18/);
  assert.equal(await page.$('#creditToggle, [name=credit]'),null);
  assert.equal(await page.$eval('#size',el=>el.textContent),'Upload up to 15 photographs.');
  assert.equal(await page.$eval('#terms',el=>el.textContent),permission.Photo);
  if (process.env.EVIDENCE_SHOTS) await page.screenshot({path:'.wrangler/mobile.png',fullPage:true});
  await page.click('#ideas summary');
  await page.click('#ideas details summary');
  await page.waitForSelector('#gates g');
  assert.equal(await page.$$eval('#gates g',nodes=>nodes.length),37);
  assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await page.click('#ideas summary');
  await page.type('[name=claim]','The sign says <Gate 18> in blue lettering.');
  await (await page.$('#file')).uploadFile('docs/images/airport-gate.png');
  await page.waitForSelector('#send:enabled');
  const firstResponse=submissionId();
  await page.click('#send');
  await page.waitForSelector('#receipt',{visible:true});
  const id=await firstResponse;
  assert.ok(id && !await page.$eval('#receipt',(el,id)=>el.textContent.includes(id),id));
  assert.equal(await page.$eval('#title',el=>el.textContent),'Photo received ✓');
  await page.waitForSelector('#submission',{visible:true,timeout:3500});
  assert.ok(await page.$eval('#send',el=>el.disabled));
  assert.equal(await page.$eval('#comment',el=>el.value),'');
  const record=api+'/library/'+id;
  assert.equal((await fetch(record+'/photo')).status,401);
  const response=await fetch(record+'/photo',{headers});
  assert.equal(response.status,200);
  assert.match(response.headers.get('cache-control'),/no-store/);
  assert.ok((await bucket.get(id)).size>500);
  assert.equal((await (await fetch(record,{headers})).json()).camera,'[1,2,3,4,5,6]');
  await page.setViewport({width:1280,height:900});
  await page.goto(localURL+'/');
  await Promise.all([page.waitForNavigation(),page.click('a[href="/evidence/review/"]')]);
  assert.equal(page.url(),localURL+'/evidence/review/');
  await page.type('#key',key);
  await page.click('#auth button');
  await page.waitForSelector('.result');
  await page.click('.result');
  await page.waitForFunction(()=>document.querySelector('#photo').naturalWidth>0);
  assert.equal(await page.$eval('#metadata dd',el=>el.textContent),'The sign says <Gate 18> in blue lettering.');
  if (process.env.EVIDENCE_SHOTS) await page.screenshot({path:'.wrangler/review.png',fullPage:true});
  await page.select('#decision [name=subject]','Gate signage');
  assert.equal(await page.$eval('#identity',e=>e.textContent),'Reviewing as verde88');
  await page.select('#decision select[name=status]','Reviewed');
  await page.type('[name=note]','Confirmed sign location');
  await page.click('#decision button');
  await page.waitForFunction(()=>!document.querySelector('#decision').inert && document.querySelector('#heading').textContent.includes('Gate signage'));
  await page.click('#related');
  await page.waitForFunction(()=>!document.querySelector('[aria-current]'));
  await page.waitForFunction(()=>document.querySelectorAll('.result').length===2);
  await page.click('.result');
  await page.waitForSelector('#decision',{visible:true});
  await page.waitForFunction(()=>document.querySelector('#photo').naturalWidth>0);
  const link='https://github.com/ace319/open-aus/pull/21';
  for (const status of ['Accepted','Modeled','Verified']) {
    await page.select('#decision [name=status]',status);
    await page.type('[name=note]','Test finding');
    if (['Modeled','Verified'].includes(status)) await page.type('[name=link]',status==='Modeled'?link.replace('open-aus','aus-live'):link);
    await page.click('#decision button');
    await page.waitForFunction(s=>!document.querySelector('#decision').inert && document.querySelector('#history article:last-child b')?.textContent===s,{},status);
  }
  const act=revision=>fetch(record,{method:'POST',headers,body:JSON.stringify({revision,status:'Rejected',note:'test removal',link:'',reviewer:'test'})});
  assert.equal((await act(0)).status,409);
  assert.equal((await act(4)).status,200);
  assert.equal(await bucket.get(id),null);
  assert.equal((await fetch(record+'/photo',{headers})).status,404);
  const history=(await (await fetch(record,{headers})).json()).history;
  assert.equal(history.length,6);
  assert.ok(history.slice(1).every(event=>event.reviewer==='verde88'));
  await page.goto(origin+'/evidence/#kind=Correction');
  await page.waitForSelector('#linkBox',{visible:true});
  await page.click('#ideas summary');
  await page.click('#requests button');
  await page.type('[name=claim]','The bridge has an extra window');
  assert.equal(await page.$eval('#terms',el=>el.textContent),permission.Correction);
  const secondResponse=submissionId();
  await page.click('#send');
  await page.waitForSelector('#receipt',{visible:true});
  assert.equal((await bucket.list()).objects.length,0);
  const other=await secondResponse;
  await page.goto(localURL+'/evidence/review/#'+other);
  await page.type('#key',ace);
  await page.click('#auth button');
  await page.waitForSelector('#detail',{visible:true});
  assert.equal(await page.$eval('#reference',el=>el.textContent),other);
  assert.equal(await page.$eval('#identity',e=>e.textContent),'Reviewing as Ace Dowling');
  await page.select('#decision [name=status]','Reviewed');
  await page.type('[name=note]','Checked written feedback');
  await page.click('#decision button');
  await page.waitForFunction(()=>document.querySelector('#history article:last-child b')?.textContent==='Reviewed');
  const reviewed=await (await fetch(api+'/library/'+other,{headers})).json();
  assert.equal(reviewed.history.at(-1).reviewer,'Ace Dowling');
  await Promise.all([page.waitForNavigation(),page.click('#lock')]);
  await page.waitForSelector('#auth',{visible:true});
  await Promise.all([page.waitForNavigation(),page.click('a.brand')]);
  assert.equal(page.url(),localURL+'/');
  // No context, comment or personal identity, two images in one submission.
  await page.goto(origin+'/evidence/');
  await page.waitForSelector('#submission',{visible:true});
  await (await page.$('#file')).uploadFile('docs/images/airport-gate.png','airport/film/hero.jpg');
  await page.waitForSelector('#send:enabled');
  const batchResponse=submissionId();
  await page.click('#send');
  await page.waitForSelector('#receipt',{visible:true});
  const batch=await batchResponse;
  const matches=await (await fetch(api+'/library?q='+batch,{headers})).json();
  assert.equal(matches.items.length,2);
  for (const item of matches.items) {
    const row=await (await fetch(api+'/library/'+item.id,{headers})).json();
    assert.equal(row.permission,permission.Photo);
    assert.equal(row.batch,batch);
    assert.equal(row.area,'Unassigned');
    assert.equal(row.claim+row.credit+row.camera,'');
  }
  await page.goto(origin+'/evidence/');
  await page.waitForSelector('#submission',{visible:true});
  const file=await page.$('#file');
  await file.uploadFile(...Array(16).fill('airport/film/hero.jpg'));
  await page.waitForFunction(()=>document.querySelector('#error').textContent.includes('15'));
  assert.ok(await page.$eval('#send',el=>el.disabled));
  await file.uploadFile(...Array(15).fill('airport/film/hero.jpg'));
  await page.waitForSelector('#send:enabled');
  const top=await page.$eval('#send',el=>el.getBoundingClientRect().top);
  await page.waitForFunction(()=>document.querySelectorAll('#preview img').length===15);
  assert.equal(await page.$eval('#send',el=>el.getBoundingClientRect().top),top);
  await page.click('#send');
  await page.waitForSelector('#receipt',{visible:true});
  assert.equal((await bucket.list()).objects.length,17);
  await page.goto(origin+'/airport/?flights=explore');
  await page.waitForFunction(()=>window.__debug?.ui && !document.body.classList.contains('approaching')
    && getComputedStyle(document.querySelector('.ui-search input')).visibility==='visible',{timeout:60000});
  await page.focus('.ui-search input');
  await page.keyboard.sendCharacter('Gate 18');
  await page.waitForSelector('.ui-search .ui-row',{visible:true});
  await page.keyboard.press('Enter');
  await page.waitForSelector('.ui-card [data-evidence]',{visible:true});
  const context=await page.$eval('.ui-card [data-evidence]',a=>{
    a.addEventListener('click',e=>e.preventDefault(),{once:true});
    a.click();
    return a.hash;
  });
  const params=new URLSearchParams(context.slice(1));
  assert.equal(params.get('area'),'Gate 18');
  assert.equal(params.get('view').split(',').length,6);
  async function panel(selector,expected) {
    await page.waitForSelector(selector,{visible:true,timeout:30000});
    await page.click(selector);
    const iframe=await page.waitForSelector('#photo-dialog[open] iframe',{visible:true});
    const child=await iframe.contentFrame();
    await child.waitForSelector('#submission',{visible:true});
    assert.equal(await child.$eval('#terms',el=>el.textContent),permission.Photo);
    assert.equal(await child.$('[name=credit]'),null);
    if (expected) assert.match(await child.$eval('#context',el=>el.textContent),expected);
    await page.waitForFunction(()=>document.querySelector('#photo-dialog iframe').offsetHeight>340);
    assert(await child.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    return child;
  }
  async function closePanel() {
    await page.click('#photo-dialog button');
    await page.waitForSelector('#photo-dialog iframe',{hidden:true});
  }
  async function shot(name) {
    if (process.env.EVIDENCE_SHOTS) await page.screenshot({path:'.wrangler/'+name+'.png'});
  }
  await panel('.ui-card [data-evidence]',/Gate 18/);
  await closePanel();
  await page.click('.ui-card .x');
  await shot('aerial-controls');
  const cameraPosition=await page.$eval('.ui-tools .photo-camera',el=>el.getBoundingClientRect().x);
  await panel('.ui-tools .photo-camera',/3D view/);
  await shot('toolbar');
  await closePanel();
  await page.click('.ui-about-btn');
  await panel('.ui-about [data-evidence]',/3D view/);
  await closePanel();
  if (await page.$('.ui-about.open')) await page.click('.ui-about-btn');
  await page.click('.ui-tools .ui-inside');
  await page.waitForSelector('.walk-options .photo-camera',{visible:true,timeout:30000});
  await page.waitForFunction(()=>getComputedStyle(document.querySelector('.walk-fade')).opacity==='0');
  await shot('terminal-controls');
  assert.equal(await page.$eval('.walk-options .photo-camera',el=>el.getBoundingClientRect().x),cameraPosition);
  await page.click('.walk-help');
  assert.equal(await page.$eval('.walk-help',el=>el.getAttribute('aria-pressed')),'false');
  await page.click('.walk-help');
  await panel('.walk-options .photo-camera',/Interior details/);
  await shot('inside');
  await closePanel();
  for (const width of [1024,768,390,320]) {
    await page.setViewport({width,height:800});
    assert(await page.evaluate(()=>{
      const boxes=['.walk-map','.walk-go','.walk-out','.walk-options .photo-camera','.walk-help'].map(sel=>document.querySelector(sel).getBoundingClientRect());
      return boxes.every((r,i)=>r.x>=0 && r.right<=innerWidth && r.width>=43 && boxes.slice(i+1).every(s=>
        r.right<=s.left || s.right<=r.left || r.bottom<=s.top || s.bottom<=r.top));
    }), 'Terminal controls overlap at '+width);
    if (width===390) await shot('terminal-mobile');
  }
  await page.click('.walk-out');
  await page.waitForSelector('.ui-tools .photo-camera',{visible:true});
  await shot('aerial-mobile');
  await page.setViewport({width:390,height:844,isMobile:true,hasTouch:true});
  await page.goto(origin+'/plane/');
  await panel('.hud.photo-camera',/Aircraft markings/);
  await shot('gallery');
  await closePanel();
  await page.goto(origin+'/');
  await page.waitForSelector('nav [data-evidence]',{visible:true});
  await shot('splash');
  const formFrame=await panel('nav [data-evidence]');
  await shot('splash-open');
  await (await formFrame.$('#file')).uploadFile('airport/film/hero.jpg');
  await formFrame.waitForSelector('#preview img',{visible:true});
  await formFrame.waitForFunction(()=>document.querySelector('main').offsetHeight===innerHeight);
  const bounds=()=>page.$eval('#photo-dialog',el=>[el.offsetTop,el.offsetHeight]);
  const before=await bounds();
  await formFrame.click('#comment');
  await formFrame.type('#comment','A new sign.');
  assert.deepEqual(await bounds(),before);
  const pending=new Promise(resolve=>{ holdUpload=resolve; });
  const panelResponse=submissionId();
  await formFrame.click('#send');
  const request=await pending;
  holdUpload=null;
  await page.click('#photo-dialog button');
  await page.waitForSelector('#photo-status',{visible:true});
  await request.continue();
  await page.waitForFunction(()=>document.querySelector('#photo-status').textContent.includes('received'));
  // Measure the receipt in the browser. A busy renderer can acknowledge the
  // Puppeteer click well after the dialog has already opened.
  await page.evaluate(()=>{
    const notice=document.querySelector('#photo-status'), dialog=document.querySelector('#photo-dialog');
    notice.addEventListener('click',()=>{
      const opened=performance.now();
      dialog.addEventListener('close',()=>{dialog.dataset.visibleMs=performance.now()-opened;},{once:true});
    },{once:true});
  });
  await page.click('#photo-status');
  await formFrame.waitForSelector('#receipt',{visible:true});
  assert.equal(await formFrame.$eval('#receipt',el=>el.textContent.trim()),'Thank you for helping build Open AUS.');
  const receipt=await panelResponse;
  assert.ok(receipt && !await formFrame.$eval('#receipt',(el,id)=>el.textContent.includes(id),receipt));
  const saved=await (await fetch(api+'/library/'+receipt,{headers})).json();
  assert.equal(saved.permission,permission.Photo);
  assert.equal(saved.claim,'A new sign.');
  await page.waitForSelector('#photo-dialog',{hidden:true,timeout:3500});
  await page.waitForSelector('#photo-dialog[data-visible-ms]');
  const visibleMs=await page.$eval('#photo-dialog',el=>Number(el.dataset.visibleMs));
  assert.ok(visibleMs>=1850, `Receipt visible for ${visibleMs} ms`);
  await panel('#about [data-evidence]');
  await closePanel();
  assert.deepEqual(errors,[]);
  // Hit the database trigger with temporary rows only, without generating traffic.
  await db.prepare(`WITH RECURSIVE n(i) AS (VALUES(1) UNION ALL SELECT i+1 FROM n WHERE i<79)
    INSERT INTO evidence SELECT 'test-'||n.i,area,subject,kind,observed,claim,locator,limits,edits,credit,source,camera,permission,created,batch
    FROM evidence, n WHERE id=?`).bind(id).run();
  assert.equal((await submit(correction)).status,429);
  console.log('Passed mobile upload, private storage, access checks, conflicting records, review history and rejection.');
} finally {
  local?.close();
  await browser?.close();
  await mf.dispose();
}

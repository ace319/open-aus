// Pinch, slide and tap on an emulated phone, against the local build only.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
const origin=new URL(process.argv[2]||'http://127.0.0.1:8796').origin;
if(!['localhost','127.0.0.1'].includes(new URL(origin).hostname))throw Error('Expected a local server');
const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,pipe:true,
  defaultViewport:{width:390,height:844,deviceScaleFactor:2,isMobile:true,hasTouch:true}});
const wait=ms=>new Promise(r=>setTimeout(r,ms));
const errors=[];
async function open(path){
  const p=await browser.newPage();
  p.on('pageerror',e=>errors.push(e.message));
  await p.setRequestInterception(true);
  p.on('request',r=>{
    const url=new URL(r.url());
    if(url.pathname.startsWith('/api/'))return r.respond({status:503,body:'{}'});
    if(url.origin!==origin && !['blob:','data:'].includes(url.protocol))return r.respond({status:200,body:''});
    return r.continue();
  });
  await p.goto(origin+path,{waitUntil:'domcontentloaded'});
  return p;
}
try{
  let p=await open('/airport/?flights=explore&welcome=0&arrival=0&quality=lite');
  await p.waitForFunction(()=>window.__ready?.ui && __debug.ui.items.length,{timeout:60000});
  await wait(2500);
  let cdp=await p.createCDPSession();
  const touch=(type,points)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints:points.map(([x,y],id)=>({x,y,id}))});
  const distance=()=>p.evaluate(()=>__debug.camera.position.distanceTo(__debug.controls.target));

  /* Two fingers: the ground first between them has to stay between them. */
  const groundAt=(x,y)=>p.evaluate((x,y)=>{
    const {THREE:T,camera}=__debug,ray=new T.Raycaster();
    camera.updateMatrixWorld();
    ray.setFromCamera(new T.Vector2(x/innerWidth*2-1,1-y/innerHeight*2),camera);
    const {origin:o,direction:v}=ray.ray,k=-o.y/v.y;
    return [o.x+v.x*k,0,o.z+v.z*k];
  },x,y);
  const onScreen=point=>p.evaluate(a=>{
    const v=new __debug.THREE.Vector3(...a).project(__debug.camera);
    return [(v.x+1)/2*innerWidth,(1-v.y)/2*innerHeight];
  },point);
  const middle=([a,b])=>[(a[0]+b[0])/2,(a[1]+b[1])/2];
  async function pinch(name,from,to){
    const spot=await groundAt(...middle(from)),before=await distance();
    await touch('touchStart',from);
    for(let i=1;i<=12;i++){
      await touch('touchMove',from.map((q,j)=>q.map((v,k)=>v+(to[j][k]-v)*i/12)));
      await wait(16);
    }
    await wait(200);
    const got=await onScreen(spot),want=middle(to),off=Math.hypot(got[0]-want[0],got[1]-want[1]);
    await touch('touchEnd',[]);
    await wait(500);
    assert.ok(off<8,`${name}: the spot between the fingers slid ${Math.round(off)} px away`);
    return await distance()/before;
  }
  assert.ok(await pinch('spread',[[250,560],[310,560]],[[190,560],[370,560]])<0.6,'spreading zooms in');
  await pinch('slide',[[150,520],[250,520]],[[110,600],[210,600]]);
  assert.ok(await pinch('pinch',[[80,520],[320,520]],[[170,520],[230,520]])>1.8,'pinching zooms out');
  assert.equal(await p.evaluate(()=>visualViewport.scale),1,'the page itself never zooms');
  assert.equal(await p.evaluate(()=>document.body.classList.contains('has-card')),false,'pinching never opens a card');
  console.log('Pinch and slide kept their spot between the fingers');

  /* Taps, from above a gate so that its aircraft stands clear of the next one. */
  // A new tab: Chrome drops emulated touches on a page loaded over one that was pinched.
  await p.close();
  p=await open('/airport/?flights=explore&welcome=0&arrival=0&quality=lite&pick=gate-9');
  cdp=await p.createCDPSession();
  const opened=()=>p.evaluate(()=>document.body.classList.contains('has-card') && (__debug.ui.items.find(i=>i.group===__debug.ui.selectedGroup)?.gate || 'other'));
  await p.waitForFunction(()=>window.__ready?.ui && document.querySelector('.has-card .ui-card [data-more]'),{timeout:60000});
  await wait(2200);

  const card=await p.$eval('.ui-card',el=>({tall:el.clientHeight,all:el.scrollHeight,
    low:Math.max(...[...el.querySelectorAll('.acts button,[data-more]')].map(b=>b.getBoundingClientRect().bottom))}));
  assert.ok(card.all<=card.tall+2,'the short card shows whole, without scrolling');
  assert.ok(card.low<=844,'every button is on the screen');
  const press=async selector=>{
    const at=await p.$eval(selector,el=>{const r=el.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];});
    await touch('touchStart',[at]);await wait(60);await touch('touchEnd',[]);await wait(400);
  };
  const more='[data-more]',size=()=>p.$eval('.ui-card',el=>el.scrollHeight);
  await press(more);
  assert.equal(await p.$eval(more,el=>el.getAttribute('aria-expanded')),'true');
  assert.ok(await size()>card.all+40,'More details opens the rest');
  await press(more);
  assert.equal(await p.$eval(more,el=>el.getAttribute('aria-expanded')),'false');
  assert.ok(Math.abs(await size()-card.all)<3,'Fewer details closes it again');
  console.log('The short card fits and More details opens the rest');

  const close=async()=>{if(await opened()){await p.$eval('.ui-card .x',el=>el.click());await wait(900);}};
  await close();
  assert.equal(await opened(),false);
  // The aircraft's middle on screen, and a point a fingertip away from its body that touches none of its parts.
  const aim=()=>p.evaluate(()=>{
    const {THREE:T,camera,ui}=__debug,it=ui.items.find(i=>String(i.gate)==='9');
    const at=s=>{const v=new T.Vector3(it.center.x+it.dir[0]*s,it.center.y,it.center.z+it.dir[1]*s).project(camera);return [(v.x+1)/2*innerWidth,(1-v.y)/2*innerHeight];};
    const c=at(0),n=at(it.dims.length/2),l=Math.hypot(n[0]-c[0],n[1]-c[1]),side=[-(n[1]-c[1])/l,(n[0]-c[0])/l];
    const ray=new T.Raycaster();
    let beside=null;
    for(const k of [20,-20])for(const along of [0.5,0.7,0.85,0.3,-0.3,-0.6]){
      const q=at(it.dims.length/2*along),x=q[0]+side[0]*k,y=q[1]+side[1]*k;
      ray.setFromCamera(new T.Vector2(x/innerWidth*2-1,1-y/innerHeight*2),camera);
      if(!beside && document.elementFromPoint(x,y)?.tagName==='CANVAS' && !ui.items.some(o=>ray.intersectObject(o.group,true).length))beside=[x,y];
    }
    return {c,beside};
  });
  async function tap(point,{to=point,hold=60,fingers=1}={}){
    const pair=q=>fingers===1?[q]:[[q[0]-70,q[1]],q];
    await touch('touchStart',pair(point));
    await wait(hold);
    if(to!==point)await touch('touchMove',pair(to));
    await touch('touchEnd',[]);
    await wait(500);
    return opened();
  }
  // Back away until the aircraft is small, where a fingertip needs the help.
  await p.evaluate(()=>{
    const {camera,controls}=__debug;
    camera.position.sub(controls.target).multiplyScalar(3).add(controls.target);controls.update();__debug.requestDraw?.();
  });
  await wait(500);
  let a=await aim();
  assert.equal(await tap(a.c),'9','a tap on the aircraft opens its card');
  await close();
  a=await aim();
  assert.equal(await tap(a.c,{fingers:2}),false,'two fingers are not a tap');
  a=await aim();
  assert.equal(await tap(a.c,{to:[a.c[0]+45,a.c[1]]}),false,'a drag is not a tap');
  await wait(500);
  a=await aim();
  assert.ok(a.beside,'a clear spot beside the aircraft');
  assert.equal(await tap(a.beside),'9','a tap beside the aircraft opens its card');
  await close();
  a=await aim();
  assert.equal(await tap(a.c,{to:[a.c[0]+8,a.c[1]+3]}),'9','a fingertip that rolls as it lifts still taps');
  await close();
  // Bare ground, well away from every aircraft and label.
  const bare=await p.evaluate(()=>{
    const {THREE:T,camera,ui}=__debug,ends=[];
    const at=(it,s)=>{const v=new T.Vector3(it.center.x+it.dir[0]*s,it.center.y,it.center.z+it.dir[1]*s).project(camera);return v.z<1?[(v.x+1)/2*innerWidth,(1-v.y)/2*innerHeight]:null;};
    for(const it of ui.items)for(let k=-4;k<=4;k++){const q=at(it,it.dims.length/8*k);if(q)ends.push(q);}
    for(let y=780;y>200;y-=20)for(let x=40;x<360;x+=20)
      if(document.elementFromPoint(x,y)?.tagName==='CANVAS' && ends.every(q=>Math.hypot(q[0]-x,q[1]-y)>70))return [x,y];
  });
  assert.ok(bare,'some bare ground is in view');
  assert.equal(await tap(bare),false,'a tap on bare ground opens nothing');
  console.log('Taps reached the aircraft, and drags and two fingers did not');
  await p.close();

  /* The homepage builds the airport only when someone reaches for a way in. */
  const home=await open('/');
  const building=()=>home.evaluate(()=>!!document.querySelector('#viewer'));
  const scroll=await home.createCDPSession();
  await wait(1500);
  for(const place of ['flight','ramp']){
    await scroll.send('Input.synthesizeScrollGesture',{x:200,y:600,yDistance:-420,speed:1600});
    await home.waitForFunction(place=>document.querySelector('.stop.on')?.dataset.place===place,{timeout:9000},place);
    await wait(700);
  }
  await wait(2200);
  assert.equal(await building(),false,'nothing is built while someone reads');
  await home.tap('.stop.on > a');
  await home.waitForFunction(()=>document.querySelector('#viewer'),{timeout:6000});
  console.log('The homepage moved one stop a swipe and waited for a tap to build the airport');
  assert.deepEqual(errors,[]);
}finally{
  await browser.close();
}

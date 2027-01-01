// Local, read-only exploration of the grounds. Reproduce any prefix with
// node tools/visitor-patrol.mjs --explore --replay=path/to/trace.json --steps=N
import puppeteer from 'puppeteer-core';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

export function planner(seed){
  let state=seed>>>0;
  const random=()=>((state=Math.imul(1664525,state)+1013904223>>>0)/4294967296);
  const seen=new Map(),edges=new Set(),investigate=new Set();
  let last='start';
  return {edges,feedback(action,issues){
    // Try the same interaction from other views, without getting stuck
    // repeating it in the one that just failed.
    if(issues.length) investigate.add(action.kind);
  },choose(view){
    const options=view.options.map(a=>{
      const key=view.mode+'/'+a.kind;
      const boost=investigate.has(a.kind) && !seen.has(key)?3:1;
      const score=boost*(a.weight??1)*(1+random())/(1+(seen.get(key)||0))*
        (edges.has(last+'>'+key) ? .3 : 1)*(last===a.kind ? .15 : 1);
      return {a,key,score};
    }).sort((a,b)=>b.score-a.score);
    if(!options.length) throw Error('No reachable grounds actions');
    const {a,key}=options[0];
    edges.add(last+'>'+key);
    seen.set(key,1+(seen.get(key)||0));
    last=a.kind;
    return {...a,delay:['overview','home','cockpit','exit'].includes(a.kind)?3200:
      random()<.35?120:550,advance:Math.floor(1000+random()*4500),settledAdvance:a.kind==='overview'?4000:0};
  }};
}

// Observe real screen coordinates, including occlusion by other panels.
function inspect(){
  const {ui,camera,controls,cockpit,renderer,THREE}=window.__debug;
  const sel=ui.selected,cs=cockpit?.on,options=[],flags=[];
  const hit=el=>{
    const b=el.getBoundingClientRect(),x=b.x+b.width/2,y=b.y+b.height/2;
    return b.width>0 && b.height>0 && el.contains(document.elementFromPoint(x,y))?{x,y}:null;
  };
  const add=(kind,selector,weight=1)=>{
    for(const el of document.querySelectorAll(selector)){
      const point=hit(el);
      if(!point || el.disabled) continue;
      const id=el.dataset.plane,ident=el.classList.contains('runway-tag')?el.textContent:undefined;
      options.push({kind,weight,id,ident,...point});
    }
  };
  const feed=document.querySelector('.ui-feed-btn')?.getAttribute('aria-expanded')==='true';
  const filter=document.querySelector('[data-filter][aria-pressed=true]')?.dataset.filter;
  const high=camera.position.y>700;
  const mode=[cs?'cockpit':sel?sel.gate?'parked':'follow':high?'wide':'field',feed?filter:'closed'].join('/');
  if(cs) options.push({kind:'exit'});
  else{
    const unified=!!document.querySelector('#ui.one-panel');
    if(!feed) add('flights',unified?'.ui-field input':'.ui-feed-btn',3);
    if(feed) add('dismiss',unified?'.ui-feed-btn':'.ui-feed-panel .ui-x');
    for(const k of ['moving','departure','arrival']) if(k!==filter) add(k,'[data-filter="'+k+'"]',k==='moving'?3:1);
    add('overview','[data-both-runways],.box-views [data-to="field"]',4);
    add('select','.ui-feed .now [data-plane]',3);
    add('follow','[data-watch-live]',2);
    add('marker','.runway-tag',2);
    add('close','.ui-card .x',2);
    add('cockpit','[data-act="cockpit"]',1.5);
    for(const k of ['home','turn','in','out']) add(k,k==='home' && unified?'.box-views [data-to="air"]':'[data-tool="'+k+'"]');
    if(sel && !feed) options.push({kind:'escape'});
    if(feed) options.push({kind:'escape-panel',weight:1.2});
    options.push({kind:'resize',weight:high && !feed?5:.6});
    const canvas=renderer.domElement;
    const x=innerWidth*.54,y=innerHeight*.42;
    if(document.elementFromPoint(x,y)===canvas){
      for(const kind of ['orbit','pan','wheel']) options.push({kind,x,y});
    }
    if(sel && !feed && !options.some(a=>a.kind==='close')) flags.push('Close unreachable');
    if(feed && !options.some(a=>a.kind==='dismiss')) flags.push('Flights close unreachable');
    if(sel && !feed){
      const p=sel.center.clone().project(camera);
      if(Math.max(Math.abs(p.x),Math.abs(p.y),Math.abs(p.z))>1.001) flags.push('Selection off screen');
      else if(document.elementFromPoint(innerWidth*(p.x+1)/2,innerHeight*(1-p.y)/2)?.closest('.ui-card,.ui-search,.ui-map,.ui-tools'))
        flags.push('Selection behind controls');
    }
  }
  const pose=[...camera.position.toArray(),...controls.target.toArray(),camera.fov];
  if(!pose.every(Number.isFinite) || camera.position.y<0) flags.push('Invalid camera');
  const tags=[...document.querySelectorAll('.runway-tag:not([hidden])')];
  const labels=tags.map(t=>t.textContent);
  const blocked=tags.filter(t=>!hit(t)).map(t=>t.textContent);
  const ends=window.AUS.field.runways.flatMap(r=>[r.p[0],r.p.at(-1)]).map(([x,z])=>{
    const p=new THREE.Vector3(x,0,z).project(camera);
    return [p.x,p.y,p.z].map(n=>+n.toFixed(4));
  });
  const expected=ui.items.filter(i=>{
    if(!i.motion?.group.visible || !i.flight?.animating || i.flight.route?.overflight ||
       i.motion.pose.speed<=20 || i.motion.pose.height!==0) return false;
    const p=i.center.clone().project(camera);
    return Math.max(Math.abs(p.x),Math.abs(p.y))<.85 && Math.abs(p.z)<1;
  }).map(i=>i.flight.ident);
  return {mode,feed,filter,selected:sel?.id,flight:sel?.flight?.ident,cs:!!cs,
    pose,labels,expected,blocked,ends,viewport:[innerWidth,innerHeight],options,flags,time:Date.now()};
}

export function evaluateStep(action,before,after){
  const issues=[...after.flags],k=action.kind;
  if(k==='overview'){
    if(after.selected || after.feed) issues.push('Overview still tracking or panel open');
    // Ignore sub-pixel rounding at airfield scale.
    const metresPerPixel=2*Math.tan(after.pose[6]*Math.PI/360)*
      Math.hypot(...after.pose.slice(0,3).map((x,i)=>x-after.pose[i+3]))/(after.viewport?.[1]||860);
    if(Math.hypot(...after.pose.slice(3,6).map((x,i)=>x-[-535,0,640][i]))>Math.max(1,metresPerPixel))
      issues.push('Overview target displaced');
    if(after.blocked.length) issues.push('Runway label unreachable');
    if(after.expected?.length && !after.labels.length) issues.push('Missing runway labels');
  }
  if(k==='select' && after.selected!==action.id || k==='marker' && after.flight!==action.ident ||
     k==='follow' && !after.selected) issues.push('Flight selection failed');
  if(['close','escape','home'].includes(k) && after.selected) issues.push('Selection persisted');
  if(k==='flights' && !after.feed || k==='dismiss' && after.feed) issues.push('Flights toggle failed');
  if(k==='escape-panel' && after.feed) issues.push('Escape left Flights open');
  if(k==='escape-panel' && before.selected && !after.selected) issues.push('Escape cleared underlying aircraft');
  const visible=view=>view.ends?.filter(end=>end.every(v=>Math.abs(v)<=1)).length;
  if(k==='resize' && !before.selected && visible(before)===4 && visible(after)<4)
    issues.push('Runway ends lost after resizing');
  if(['arrival','departure','moving'].includes(k) && after.filter!==k) issues.push('Filter unchanged');
  if(k==='cockpit' && !after.cs || k==='exit' && after.cs) issues.push('Cockpit transition failed');
  if(['in','out','wheel','orbit','pan'].includes(k) && before.pose.every((v,i)=>Math.abs(v-after.pose[i])<1e-5))
    issues.push('Camera input had no effect');
  return issues;
}

export async function explore(server){
  const arg=k=>process.argv.find(s=>s.startsWith('--'+k+'='))?.split('=').slice(1).join('=');
  const replay=arg('replay')?JSON.parse(await readFile(arg('replay'),'utf8')):null;
  const seed=Number(replay?.seed??arg('seed')??42);
  const count=Number(arg('steps')??replay?.steps.length??40);
  const mobile=!!(replay?.mobile??process.argv.includes('--mobile'));
  const [width,height]=replay?.initial?.viewport??(arg('size')|| (mobile?'390x844':'1360x860')).split('x').map(Number);
  if(![width,height].every(n=>Number.isInteger(n)&&n>=320&&n<=3840)) throw Error('Invalid viewport');
  const start=replay?.start??Date.parse('2026-12-27T'+(arg('utc')||'15:46:07')+'Z');
  if(!Number.isInteger(seed)||!Number.isInteger(count)||count<1||count>500||!Number.isFinite(start)) throw Error('Invalid exploration options');
  const out=resolve('airport/shots/visitor','explore-'+seed+'-'+Date.now());
  await mkdir(out,{recursive:true});
  console.log('Visitor evidence',out);
  const trace={seed,start,mobile,steps:[],errors:[],complete:false};
  const save=()=>writeFile(resolve(out,'trace.json'),JSON.stringify(trace,null,2));
  const plan=planner(seed);
  const transitions=new Set();
  const browser=await puppeteer.launch({headless:true,pipe:true,...(process.env.CHROME_PATH?
    {executablePath:process.env.CHROME_PATH}:{channel:'chrome'}),
    defaultViewport:{width,height,isMobile:mobile,hasTouch:mobile}});
  try{
    await new Promise(done=>server.listen(0,'127.0.0.1',done));
    const origin='http://127.0.0.1:'+server.address().port;
    const page=await browser.newPage();
    page.on('pageerror',error=>trace.errors.push(error.message));
    await page.setRequestInterception(true);
    page.on('request',req=>{
      const url=new URL(req.url());
      const local=url.origin===origin || url.protocol==='data:';
      return local && req.method()==='GET'?req.continue():req.abort();
    });
    await page.evaluateOnNewDocument(start=>{window.now=start;Date.now=()=>window.now;},start);
    await page.goto(origin+'/airport/?flights=replay&quality=full&activity=1&welcome=0');
    await page.waitForFunction(()=>window.__ready?.detailAfterMs && window.__debug?.ui.items.some(i=>i.flight?.live),{timeout:60000});
    const wait=ms=>new Promise(done=>setTimeout(done,ms));
    await wait(800);
    let before=await page.evaluate(inspect);
    trace.initial=before;
    for(let i=0;i<count;i++){
      const wanted=replay?.steps[i]?.action;
      const a=wanted?before.options.find(o=>o.kind===wanted.kind && o.id===wanted.id && o.ident===wanted.ident):plan.choose(before);
      if(!a || replay && !wanted) throw Error('Replay diverged at step '+(i+1));
      if(wanted) Object.assign(a,{delay:wanted.delay,advance:wanted.advance,settledAdvance:wanted.settledAdvance});
      const {kind,x,y}=a;
      if(kind==='resize'){
        const {width,height,...settings}=page.viewport();
        await page.setViewport({...settings,width:height,height:width});
      }
      else if(kind.startsWith('escape')||kind==='exit') await page.keyboard.press('Escape');
      else if(kind==='wheel'){await page.mouse.move(x,y);await page.mouse.wheel({deltaY:-240});}
      else if(kind==='orbit'||kind==='pan'){
        const button=kind==='pan'?'right':'left';
        await page.mouse.move(x,y);await page.mouse.down({button});
        await page.mouse.move(x+72,y+30,{steps:5});await page.mouse.up({button});
      }else await page.mouse.click(x,y);
      if(a.advance) await page.evaluate(ms=>{window.now+=ms;document.dispatchEvent(new Event('visibilitychange'));},a.advance);
      await wait(a.delay);
      if(a.settledAdvance){
        // Advance the aircraft after the camera has had time to settle.
        await page.evaluate(ms=>{window.now+=ms;document.dispatchEvent(new Event('visibilitychange'));},a.settledAdvance);
        await wait(550);
      }
      let after=await page.evaluate(inspect);
      let issues=evaluateStep(a,before,after);
      if(issues.length){
        await wait(1600);
        after=await page.evaluate(inspect);
        issues=evaluateStep(a,before,after);
      }
      const {options,...state}=after;
      plan.feedback(a,issues);
      transitions.add(before.mode+' → '+kind+' → '+after.mode);
      const step={action:a,state,issues};
      if(issues.length){
        step.shot='step-'+(i+1)+'.jpg';
        await page.screenshot({path:resolve(out,step.shot),quality:85});
      }
      trace.steps.push(step);
      console.log(i+1,kind,after.mode,after.flight||'',issues.join(','));
      before=after;
      trace.transitions=transitions.size;
      await save();
    }
    trace.complete=true;
    if(trace.errors.length || trace.steps.some(s=>s.issues.length)) process.exitCode=1;
  }finally{
    await save();await browser.close();server.close();
  }
}

// Local-only Chrome harness. Feed private observations over a DevTools pipe.
// Instrument the in-memory response only, never edit the public entry point.
import puppeteer from 'puppeteer-core';
import {readFile} from 'node:fs/promises';
import {server} from './visitor-server.mjs';

function attach(){
  const cache=new Map();
  window.driveCombined=(frame,rows,now)=>{
    for(const plane of cache.values())plane.group.visible=false;
    plans=[];
    for(const [id,pose] of frame){
      const raw=rows.get(id);
      if(!raw)continue;
      const row=pose.market?{...raw,ident:pose.ident,type:pose.type,partnerNumber:pose.partnerNumber}:raw;
      let plane=cache.get(id);
      if(plane && (plane.market!==pose.market || plane.modelType!==row.type || plane.modelIdent!==row.ident)){
        release(plane.group,true);
        cache.delete(id);
        plane=null;
      }
      if(!plane){
        const choice=model(row);
        if(!choice)continue;
        plane={...build(choice),...choice,parked:null,market:pose.market,modelType:row.type,modelIdent:row.ident};
        position(plane,row,kit,'FlyItalyADSB',glide);
        fleet.add(plane.group);
        cache.set(id,plane);
      }
      plane.flight.row=row;
      plane.flight.gate=pose.gate;
      const plan=plane.testPlan??={plane,row:{...row,start:now},buffered:true,duration:3600};
      if(now-plan.lastFrame>300){
        plan.lastFrame=now;
        plan.lastSample=undefined;
      }
      plan.sample=()=>pose;
      plans.push(plan);
    }
    return advance(now);
  };
}

export async function visit(input){
  const live=await readFile('dist/airport/live.js','utf8');
  const patched=live.replace(/function advance\(\)\s*\{\s*const now=Date.now\(\)\+offset;/,'function advance(now=Date.now()+offset){')
    .replace('return {apply:receive', '('+attach.toString()+')(); return {apply:receive')
    .replace('const {segment,step}=roster(ctx);','roster(ctx); ctx.waiting?.(false,true); return {};');
  if(!patched.includes('function advance(now=')||!patched.includes('window.driveCombined'))throw Error('Unexpected roster');
  const engine=await readFile('airport/combined-movement.mjs','utf8');
  const browser=await puppeteer.launch({headless:true,pipe:true,channel:'chrome',protocolTimeout:300000,
    defaultViewport:{width:960,height:540},args:['--enable-unsafe-swiftshader']});
  try{
    await new Promise(done=>server.listen(0,'127.0.0.1',done));
    const origin='http://127.0.0.1:'+server.address().port;
    const page=await browser.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.name));
    await page.setRequestInterception(true);
    page.on('request',req=>{
      const url=new URL(req.url());
      if(url.protocol==='data:'||url.protocol==='blob:')return req.continue();
      if(url.origin!==origin||req.method()!=='GET')return req.abort();
      if(url.pathname==='/airport/live.js')return req.respond({contentType:'application/javascript',body:patched});
      if(url.pathname==='/local-engine.mjs')return req.respond({contentType:'application/javascript',body:engine});
      return req.continue();
    });
    await page.goto(origin+'/airport/?flights=replay&quality=full&welcome=0');
    await page.waitForFunction(()=>window.__ready?.detailAfterMs&&window.driveCombined!=null,{timeout:60000});
    const result=await page.evaluate(async({events,start,end,crossings,ids,original,ticks,changes,control})=>{
      const {CombinedMovement,DisplayMovement}=await import('/local-engine.mjs');
      const A=window.AUS,options={A,glide:A.glide(A.field),delay:6,reconcile:!original};
      const engine=changes&&!control?new DisplayMovement(options):new CombinedMovement(options);
      const stats=()=>({switches:0,steps:0,jumps:0,freezes:0,returns:0,sharp:0,turns:0,highSpeed:0});
      const windows={follow:stats(),explore:stats()},elapsed=new Map(),speeds=new Map();
      let change=0;
      const {scene,renderer,THREE}=window.__debug;
      // The overview's adaptive near plane can reach 200 m, farther
      // than the visitor's close shot. Use the normal close-view range.
      const camera=window.__debug.camera.clone();
      camera.near=.3;
      camera.far=45000;
      camera.clearViewOffset();
      camera.updateProjectionMatrix();
      const rows=new Map(),seen=new Set(),flips=[],prior=new Map(),returned=new Set();
      const regional=new Set(),corrected=new Set(),gated=new Set();
      let index=0,poses=0,draws=0,invalid=0,gear=0,hidden=0,returns=0,frames=0;
      const samples=new Map(ticks);
      const tally=()=>({total:0,visible:0,moving:0,gated:0,projected:0});
      const ground=tally(),apron=tally(),nearGate=tally();
      const labels=new Set();
      const gl=renderer.getContext();
      let next=0;
      // Resolve the switch windows at 60 Hz. Compare displacements every
      // 200 ms in both runs so velocity thresholds are independent of fps.
      for(let j=changes&&!control?-60:0;j<=(Math.floor(end)-Math.ceil(start))*60;j++){
        const t=Math.ceil(start)+j/60,now=t+engine.delay;
        if(changes && changes[change+1]?.at<=now){
          change++;
          windows[changes[change].interval===4?'follow':'explore'].switches++;
        }
        const near=change && now-changes[change].at<8;
        if(!near && j%12 && !(changes && changes[change+1]?.at-now<1.2))continue;
        while(index<events.length&&events[index].received<=now){
          const e=events[index++];
          engine.ingest(e);
          if(e.source==='fia')rows.set(e.id,e);
        }
        const frame=engine.frame(now);
        if(j<0)continue;
        const planes=window.driveCombined(frame,rows,t*1000);
        frames++;
        if(j%60===0){
          const drawn=new Set(planes.filter(p=>p.group.visible).map(p=>p.flight.row.id));
          for(const r of samples.get(t)||[]){
            if(r.kind==='air')continue;
            const p=frame.get(r.id);
            const counters=[ground];
            if(r.kind==='apron')counters.push(apron);
            if(r.nearGate)counters.push(nearGate);
            for(const c of counters){
              c.total++;
              if(!drawn.has(r.id)||!p||p.height>0)continue;
              c.visible++;
              if(p.mode!=='parked')c.moving++;
              if(p.mode==='project')c.projected++;
              if(p.gate)c.gated++;
            }
          }
        }
        for(const plane of planes){
          const id=plane.flight.row.id,p=frame.get(id),g=plane.group,prev=prior.get(id);
          if(changes && ids.includes(id)){
            const bucket=windows[changes[change].interval===4?'follow':'explore'];
            if(near && prev && p.t-prev.t>.21)bucket.returns++;
            if(j%12===0){
              const old=elapsed.get(id);
              if(old&&t-old.t<.21){
                const d=Math.hypot(p.x-old.x,p.z-old.z),v=5*d;
                if(near){
                  bucket.steps++;
                  if(Math.abs(p.yaw-old.yaw)>.01)bucket.turns++;
                  if(p.speed>25)bucket.highSpeed++;
                  if(d>Math.max(p.speed,old.speed)*.30+1)bucket.jumps++;
                  if(d<.01&&Math.min(p.speed,old.speed)>2)bucket.freezes++;
                  const last=speeds.get(id);
                  if(last!=null&&Math.abs(v-last)>Math.max(3,.35*last))bucket.sharp++;
                }
                speeds.set(id,v);
              }else speeds.delete(id);
              elapsed.set(id,p);
            }
          }
          poses++;
          seen.add(id);
          if(p.market)labels.add([plane.operator,plane.livery,plane.type].join('/'));
          if(plane.flight.gate)gated.add(id);
          if(plane.operator&&plane.livery!=='house'&&p.market)regional.add(id);
          if(p.corrected && plane.type==='e175' && plane.livery==='american')corrected.add(id);

          if(!g.visible)hidden++;
          if(!Number.isFinite(g.position.y+g.rotation.x+g.rotation.z+plane.extension)||
             Math.hypot(g.position.x-p.x,g.position.z-p.z)>0.01)invalid++;
          if(!p.height&&plane.extension!==1)gear++;
          if(prev&&p.t-prev.t<.21){
            if(!!p.height!==!!prev.height)flips.push({id,t,arrival:!p.height});
          }else if(prev&&ids.includes(id)){returns++;returned.add(id)}
          prior.set(id,p);
        }
        if(j>=next&&planes.length){
          const near=crossings.find(c=>Math.abs(t-c.t)<20&&planes.some(p=>p.flight.row.id===c.id));
          const subject=planes.find(p=>p.flight.row.id===near?.id)||planes.find(p=>p.pose.speed>1&&!p.pose.height)||planes[0];
          const target=subject.group.position;
          camera.position.copy(target).add(new THREE.Vector3(75,38,85));
          camera.lookAt(target);
          renderer.render(scene,camera);
          if(gl.isContextLost()||!renderer.info.render.calls)throw Error('WebGL draw failed');
          const center=target.clone().project(camera);
          if(Math.abs(center.x)+Math.abs(center.y)>.05||Math.abs(center.z)>1)throw Error('Camera missed target');
          draws++;
          next=j+600;
        }
        if(j%6000===0)await new Promise(done=>setTimeout(done,0));
      }
      gl.finish();
      return {...(changes?{windows,delay:engine.delay}:{}),ground,apron,nearGate,labels:[...labels],regional:regional.size,corrected:corrected.size,gated:gated.size,frames,poses,draws,invalid,gear,hidden,returns,returningTargets:returned.size,models:seen.size,
        movers:ids.filter(id=>seen.has(id)).length,
        crossings:crossings.filter(e=>flips.some(f=>e.id===f.id&&e.arrival===f.arrival&&Math.abs(e.t-f.t)<=30)).length,
        contextLost:gl.isContextLost()};
    },input);
    return {...result,errors};
  }finally{await browser.close();server.close()}
}

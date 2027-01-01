// Follow one Explore aircraft on the viewer's shared clock, across both
// roster changes. Only the visitor runs this probe. No live data is needed.
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

function install(requested){
  const {THREE:T,renderer,scene,camera,controls,groups,traffic,ui,movers}=__debug;
  let plane=movers.find(m=>m.arrival && m.arrival.t<=m.arrival.path.events.landing+0.01);
  if(!plane) throw Error('No touchdown in paused Explore lineup');
  const gate=requested||plane.arrival.stand.gate;
  if(requested){
    ui.select('gate-'+gate,{snap:true});
    if(!ui.selectedGroup) throw Error('Select an occupied Explore gate');
    traffic.depart(gate);
    if(traffic.queued(gate)) traffic.clearance(gate);
    plane=movers.find(m=>m.departure?.stand.gate===gate);
    if(!plane) throw Error('No departure at '+gate);
    if(traffic.playing) traffic.toggle();
  }else ui.select(ui.items.find(i=>i.motion===plane).id,{snap:true});
  let draws=0;
  const render=renderer.render;
  renderer.render=function(world,...args){
    const result=render.call(this,world,...args);
    if(world===scene) draws++;
    return result;
  };
  const mask=new T.WebGLRenderTarget(320,180);
  const pixels=new Uint8Array(320*180*4);
  const pass=new T.Scene();
  pass.background=new T.Color(0);
  const labels=['background','subject','aircraft','vehicles','bridges','terminal','airside','landside','context'];
  const mats=labels.map((_,i)=>new T.MeshBasicMaterial({color:new T.Color(i/255,0,0),toneMapped:false}));
  // Render flat object IDs with the actual camera and current transforms.
  // No color/depth readback from the live canvas. Restore materials even on failure.
  function visibility(){
    const saved=[], old=renderer.getRenderTarget(), silhouette=[];
    function include(root,index){
      if(!root) return;
      root.traverseVisible(m=>{
        if(!m.isMesh || m.material?.visible===false || m.material?.opacity===0) return;
        saved.push([m,m.material]);
        m.material=mats[index];
        pass.children.push(m);
      });
    }
    const draw=()=>{
      renderer.render(pass,camera);
      renderer.readRenderTargetPixels(mask,0,0,320,180,pixels);
    };
    const cover={};
    let edge=0,cardPixels=0;
    const rect=document.querySelector('.ui-card').getBoundingClientRect();
    try{
      renderer.setRenderTarget(mask);
      include(plane.group,1);
      draw();
      for(let i=0;i<pixels.length;i+=4) if(pixels[i]===1){
        silhouette.push(i);
        const x=i/4%320,y=179-Math.floor(i/1280);
        if(x===0||x===319||y===0||y===179) edge++;
        if(4*x>=rect.left&&4*y>=rect.top&&4*y<=rect.bottom&&4*x<=rect.right) cardPixels++;
      }
      for(const child of groups.aircraft.children) if(child!==plane.group) include(child,2);
      for(let i=3;i<labels.length;i++) include(groups[labels[i]],i);
      draw();
      for(const i of silhouette) if(pixels[i]!==1){
        const key=labels[pixels[i]]||'unknown';
        cover[key]=(cover[key]||0)+1;
      }
    }finally{
      for(const [m,material] of saved) m.material=material;
      pass.children.length=0;
      renderer.setRenderTarget(old);
    }
    return {pixels:silhouette.length,edge,cardPixels,cover,blocked:silhouette.length?
      Math.round(Object.values(cover).reduce((a,b)=>a+b,0)*1000/silhouette.length)/10:null};
  }
  const pause=()=>{if(traffic.playing) traffic.toggle();};
  const route=leg=>{
    const d=plane[leg];
    const start=d.t, end=leg==='arrival'?d.path.duration:Math.min(d.path.duration-0.1,d.path.events.takeoff+25);
    const times=new Set([start,end,...Object.values(d.path.events).filter(t=>t>=start&&t<=end)]);
    // Event buttons intentionally jump to the lead-in. Resolve the physical
    // ground crossing independently of the button's time.
    let contact;
    for(let t=start+0.1;t<=end;t+=0.1){
      const h=d.path.sample(t).height;
      if(leg==='arrival'?h<=0.001:h>0.001){contact=t; break;}
    }
    if(contact) for(const delta of [-1,-0.1,0,0.5,1]) times.add(contact+delta);
    let phase='';
    for(let t=start;t<end;t+=0.5){
      const p=d.path.sample(t);
      if(p.phase!==phase || Math.round((t-start)*2)%12===0) times.add(t);
      phase=p.phase;
    }
    if(leg==='arrival') times.add(end-0.25);
    return {gate,leg,start,end,contact,ident:plane.flight.ident,model:plane.spec.name,events:d.path.events,times:[...times].sort((a,b)=>a-b).filter((v,i,a)=>!i||v-a[i-1]>0.01||v===end)};
  };
  window.beginDeparture=()=>{
    if(plane.parked?.gate!==gate) throw Error('Did not park at assigned gate');
    traffic.depart(gate);
    if(traffic.queued(gate)) traffic.clearance(gate);
    pause();
    if(!plane.departure) throw Error('No departure clearance');
    return route('departure');
  };
  window.visitTime=async({leg,time})=>{
    const before=draws,d=plane[leg], issues=[];
    let maxStep=0, maxTurn=0, count=0;
    while(time-d.t>0.00001){
      const dt=Math.min(0.5,time-d.t), prev=plane.pose;
      traffic.seek(dt);
      pause();
      const p=plane.pose;
      if(++count>500 || !Number.isFinite(p.x+p.z+p.height+p.yaw+p.speed)) throw Error('Invalid movement');
      maxStep=Math.max(maxStep,Math.hypot(p.x-prev.x,p.z-prev.z)-(p.speed+prev.speed)*dt/2);
      maxTurn=Math.max(maxTurn,Math.abs(Math.atan2(Math.sin(p.yaw-prev.yaw),Math.cos(p.yaw-prev.yaw)))*180/Math.PI);
      if(ui.selectedGroup!==plane.group&&!issues.includes('Lost selection')) issues.push('Lost selection');
    }
    if(!count) {traffic.seek(0);pause();}
    const start=performance.now();
    while(draws===before){
      if(performance.now()-start>8000) throw Error('No viewer submission');
      await new Promise(requestAnimationFrame);
    }
    for(let n=0;n<2;n++) await new Promise(requestAnimationFrame);
    const p=plane.pose, v=visibility();
    if(!v.pixels) issues.push('Aircraft outside view');
    if(v.edge) issues.push('Touches frame edge');
    if(v.cardPixels) issues.push('Behind information card');
    if(v.blocked>=10) issues.push(v.blocked+'% hidden by '+Object.keys(v.cover).join(', '));
    if(maxStep>2) issues.push('Position step exceeds speed estimate by '+maxStep.toFixed(1)+' m');
    if(maxTurn>15) issues.push('Heading changed '+maxTurn.toFixed(1)+' degrees in at most 0.5 s');
    const eye=camera.position.clone().sub(plane.group.position).toArray();
    return {landscapeReady:!!__ready.landscapeAfterMs,time,leg,phase:plane.parked?'Parked':p.phase,gate,issues,count,maxStep,maxTurn,
      pos:plane.group.position.toArray(),eye,target:controls.target.toArray(),speed:p.speed,height:p.height,yaw:p.yaw,
      tug:!!d.tug,bridge:p.bridge,standOccupied:!!AUS.gates.find(g=>g.ref===gate)?.parked,
      selected:ui.selectedGroup===plane.group,...v};
  };
  window.returnFlight=()=>{
    // Explore schedules an inbound flight after the outbound clears the scene.
    for(let n=0;n<240;n++){
      traffic.seek(5); pause();
      const inbound=movers.find(m=>m.arrival?.stand.gate===gate);
      if(!inbound) continue;
      plane=inbound;
      const d=plane.arrival;
      traffic.seek(d.path.events.landing-d.t);pause();
      ui.select(ui.items.find(i=>i.motion===plane).id,{snap:true});
      return route('arrival');
    }
    throw Error('No inbound for '+gate);
  };
  return route(requested?'departure':'arrival');
}

export async function followFlights({page,out,path,errors}){
  const requested=process.argv.find(arg=>arg.startsWith('--gate='))?.split('=')[1];
  const rows=[],routes=[await page.evaluate(install,requested)];
  console.log(out);
  for(const leg of requested?['departure','arrival']:['arrival','departure']){
    if(leg!==routes[0].leg) routes.push(await page.evaluate(arrival=>arrival?window.returnFlight():window.beginDeparture(),leg==='arrival'));
    if(leg==='departure') await page.evaluate(async()=>{
      const start=performance.now();
      while(performance.now()-start<1800) await new Promise(requestAnimationFrame);
    });
    const route=routes.at(-1);
    console.log(leg,route.gate,route.events,route.times.length);
    for(const time of route.times){
      const row=await page.evaluate(windowArgs=>window.visitTime(windowArgs),{leg,time});
      const prev=rows.at(-1);
      if(prev?.leg===leg){
        row.eyeChange=Math.hypot(...row.eye.map((x,i)=>x-prev.eye[i]));
        if(row.eyeChange>10) row.issues.push('Camera moved '+row.eyeChange.toFixed(1)+' m relative to aircraft');
      }
      row.shot=leg+'-'+rows.length+'.jpg';
      if(prev?.phase!==row.phase||row.issues.length) console.log(time.toFixed(1),row.phase,row.issues);
      await page.screenshot({path:resolve(out,row.shot),quality:83});
      if(!rows.length && leg==='arrival' && !row.landscapeReady){
        await page.waitForFunction(()=>__ready.pieces.horizon==='ok'||__ready.landscapeAfterMs,{timeout:12000,polling:250}).catch(e=>{if(e.name!=='TimeoutError') throw e;});
        row.repeatLandscape=await page.evaluate(()=>{
          const {traffic}=__debug;
          traffic.seek(0); if(traffic.playing) traffic.toggle();
          return __ready.pieces.horizon;
        });
        console.log('Landscape on repeat',row.repeatLandscape);
        await page.evaluate(async()=>{for(let i=0;i<4;i++) await new Promise(requestAnimationFrame);});
        row.loadedShot='same-pose-repeat.jpg';
        await page.screenshot({path:resolve(out,row.loadedShot),quality:83});
      }
      rows.push(row);
      await writeFile(resolve(out,'flights.json'),JSON.stringify({path,routes,rows,errors},null,2));
    }
  }
  if(!errors.length) await (await import('./flight-gallery.mjs')).gallery([out]);
  console.log(rows.length,'frames',errors);
}

// After npm run build, serve dist locally. Set CHROME_PATH if needed.
// node tools/check-ramp-scale.mjs http://127.0.0.1:8796
// Append --playback for the viewer's loop, or --reload for separate page loads.
// Append --compare for interleaved 1/16-train tests against the pilot in PR #21.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import puppeteer from 'puppeteer-core';

const home = new URL(process.argv[2] || 'http://127.0.0.1:8796');
assert(['localhost','127.0.0.1'].includes(home.hostname));
const source = readFileSync('airport/pieces/vehicles.js','utf8');
const desktop = readFileSync('dist/airport/desktop.js','utf8');
assert(desktop.startsWith(source),'Rebuild dist before testing');
const marker = 'AUS.vehiclesPlan = plan;';
assert.equal(source.split(marker).length,2);
// Change only the test tab's unit list, before the actual mover builder runs.
// Every copy follows the same lane, starting one train spacing farther along.
const addTrains = script => script.replace(marker, marker + `
  window.rampCtx = ctx;
  const unit = plan.units.find(([route,reverse,,,parts]) =>
    route==='ring' && !reverse && parts[0]==='tractor' && parts[1]==='cartB');
  const lane = AUS.steer.road(kit.offset(plan.routes.ring,-1.9),unit[3]);
  unit[2] = 218/lane.length;
  for (let i=1;i<window.trainCount;i++) {
    const copy = unit.slice();
    // Leave the exit clear for the entire 8.53 s capture. Otherwise the
    // last tractor disappears off the route before its carts reach the end.
    const span = lane.length - 100;
    copy[2] = (20+(198+i*span/window.trainCount)%span)/lane.length;
    plan.units.push(copy);
  }
`);
let fixture=addTrains(desktop);
const compare=process.argv.includes('--compare');
const sameScene=process.argv.includes('--playback');
if (sameScene) {
  const throttle='const setMovers = (dt) => {';
  assert.equal(source.split(throttle).length,2);
  // Build 16 trains once. Switch loads without pausing aircraft, replacing the
  // camera or reloading the scene. Inactive trains have no updates or draws.
  fixture=fixture.replace(throttle,`
    const allMovers=movers.slice(), trains=allMovers.filter(m=>m.animate);
    const startingTimes=trains.map(m=>m.t);
    window.selectTrains=n=>{
      movers.length=0;
      for(const mv of allMovers) {
        if(!mv.animate) { movers.push(mv); continue; }
        const index=trains.indexOf(mv);
        mv.t=startingTimes[index];
        mv.go=1;
        mv.d=mv.lane.at(mv.t);
        const active=index%(trains.length/n)===0;
        if(active) movers.push(mv);
      }
      setMovers(0);
    };
    `+throttle);
}
const browser = await puppeteer.launch({
  headless:true, pipe:true, defaultViewport:{width:1600,height:900,deviceScaleFactor:1},
  executablePath:process.env.CHROME_PATH || (process.platform==='win32'
    ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
    : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
});
async function playback(page) {
  const cdp=await page.createCDPSession();
  await cdp.send('Emulation.setFocusEmulationEnabled',{enabled:true});
  await page.evaluateOnNewDocument(()=>{
    window.trainCount=Number(new URLSearchParams(location.search).get('testTrains'));
  });
  const loads=sameScene ? [1,4,8,16,16,8,4,1] : [1,16,16,1];
  for (const [index,n] of loads.entries()) {
    if (!sameScene || !index) {
      await page.goto(home.origin+'/airport/?flights=explore&quality=full&view=home&activity=1&testTrains='+(sameScene?16:n),
        {waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.__ready?.pieces.horizon==='ok',{timeout:120000});
    }
    await page.mouse.move(50+index,50);
    const stats=await page.evaluate(async(n,sameScene)=>{
      const {renderer,controls,traffic,camera}=__debug;
      if (!traffic.playing || !traffic.vehicles) throw Error('Expected moving traffic');
      if (sameScene) window.selectTrains(n);
      const tractors=rampCtx.group.getObjectByName('rollingTractor');
      const heads=()=>Array.from({length:tractors.count},(_,i)=>
        new __debug.THREE.Vector3().fromArray(tractors.instanceMatrix.array,16*i+12));
      const samples=[], render=renderer.render.bind(renderer);
      renderer.render=(...args)=>{
        samples.push({at:performance.now(),pace:__debug.pace,ratio:renderer.getPixelRatio()});
        render(...args);
      };
      const wait=ms=>new Promise(resolve=>setTimeout(resolve,ms));
      controls.dispatchEvent({type:'start'});
      controls.target.set(0,0,-35);
      camera.position.set(-175,260,360);
      camera.fov=39;
      camera.updateProjectionMatrix();
      controls.update();
      const results=[];
      for (const rotating of [false,true]) {
        controls.autoRotateSpeed=1;
        controls.autoRotate=rotating;
        controls.dispatchEvent({type:'change'});
        await wait(1100);
        const starts=heads();
        samples.length=0;
        await wait(sameScene?3000:4500);
        const intervals=samples.slice(1).map((s,i)=>s.at-samples[i].at).sort((a,b)=>a-b);
        if (!intervals.length) throw Error('No frames');
        const elapsed=samples.at(-1).at-samples[0].at;
        results.push({n:starts.length,view:rotating?'orbit':'stationary',
          moved:heads().filter((p,i)=>p.distanceTo(starts[i])>1).length,
          fps:+(1000*intervals.length/elapsed).toFixed(2),
          p95:+intervals[Math.ceil(.95*intervals.length)-1].toFixed(2),
          pace:[...new Set(samples.map(s=>s.pace))],ratio:[...new Set(samples.map(s=>s.ratio))]});
      }
      renderer.render=render;
      return results;
    },n,sameScene);
    console.log(JSON.stringify(stats));
    assert.ok(stats.every(s=>s.n===n && s.moved===n));
  }
}
try {
  const page=(await browser.pages())[0], errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.setRequestInterception(true);
  page.on('request',r=>{
    if (!r.url().startsWith(home.origin+'/') || r.url().includes('/api/')) return r.respond({status:200,body:''});
    if (new URL(r.url()).pathname==='/airport/desktop.js') return r.respond({
      status:200,contentType:'application/javascript',body:fixture
    });
    return r.continue();
  });
  if (sameScene || process.argv.includes('--reload')) {
    await playback(page);
    assert.deepEqual(errors,[]);
  } else {
    await page.goto(home.origin+'/airport/?flights=explore&quality=full&view=home&traffic=0',{waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__ready?.pieces.horizon==='ok',{timeout:120000});
    if (compare) {
      // Include the same runway exclusion zones in both versions of the scene.
      const base=execFileSync('git',['show','8d9bc1f:airport/pieces/vehicles.js'],{encoding:'utf8'});
      await page.addScriptTag({content:addTrains(base)+'\nwindow.pilotBuild=AUS.pieces.vehicles.build;'});
      await page.addScriptTag({content:addTrains(source)});
    }
    const results=await page.evaluate(compare=>{
      const {scene,renderer,THREE:T}=__debug, ctx=window.rampCtx;
      if (!ctx || !AUS.fleet?.ready || !renderer.shadowMap.enabled) throw Error('Need full desktop scene');
      ctx.group.visible=false;
      AUS.aircraftNear=null; // isolate motion and rendering from aircraft holds
      const gl=renderer.getContext(), ext=gl.getExtension('WEBGL_debug_renderer_info');
      const pixel=new Uint8Array(4), camera=new T.PerspectiveCamera(39,16/9,0.1,9000);
      renderer.setPixelRatio(1);
      renderer.setSize(1600,900,false);
      const counts=compare?[1,16,1,16]:[1,4,8,16];
      function make(n,index) {
        window.trainCount=n;
        const group=new T.Group();
        delete AUS.fleet.roadFlow; // independent clocks, same geometry and car slots
        const base=compare && index<2;
        const build=base ? window.pilotBuild : AUS.pieces.vehicles.build;
        const {update}=build({...ctx,group});
        update(0,0); // The two lamp materials start at the same color until the first tick.
        group.visible=false;
        scene.add(group);
        const named=name=>group.children.filter(o=>o.name===name);
        const tractors=named('rollingTractor')[0], wheels=named('trainWheel'), bars=named('cartSteering');
        const heads=base ? named('Baggage train 0') :
          Array.from({length:n},()=>({position:new T.Vector3()}));
        function readHeads() {
          if (base) return;
          if (tractors.count!==n) throw Error('Missing tractor');
          heads.forEach((o,i)=>o.position.fromArray(tractors.instanceMatrix.array,16*i+12));
        }
        readHeads();
        const starts=heads.map(o=>o.position.clone());
        if (heads.length!==n || new Set(starts.map(p=>p.x+','+p.z)).size!==n)
          throw Error('Expected distinct pilot trains');
        const sum=list=>list.reduce((s,m)=>s+m.count,0);
        const carts=[...named('rollingCartB'),...named('rollingCartC')];
        const lights=[...named('trainBeacon0'),...named('trainBeacon1')];
        function check(moved) {
          readHeads();
          if (sum(wheels)!==20*n || sum(bars)!==4*n || (!base && (sum(carts)!==4*n || sum(lights)!==n)) ||
              (moved && heads.some((o,j)=>o.position.distanceTo(starts[j])<1)))
            throw Error('Incomplete or stationary train in measured interval');
        }
        check(false);
        return {group,update,heads,check,n,base,ordinary:[],shadow:[],cpu:[]};
      }
      const frustum=new T.Frustum(), projection=new T.Matrix4();
      const sun=scene.children.find(o=>o.isDirectionalLight && o.castShadow);
      const lightDir=sun.position.clone().sub(sun.target.position).normalize();
      const rows=[];
      // Rotate the starting load each round and reverse the order every four.
      function order(k) {
        return counts.map((_,j)=>(k+(k%8<4?j:-j)+4)%4);
      }
      function stats(values) {
        const a=values.slice().sort((x,y)=>x-y);
        return [0.5,0.95].map(p=>+a[Math.ceil(p*a.length)-1].toFixed(4));
      }
      // Compare every visible transform, including the partially entered and
      // empty train states. The previous renderer used one mesh per body.
      function verify(pilot,shared) {
        const batches=shared.group.children.filter(m=>/^(rolling|trainWheel|cartSteering|trainBeacon)/.test(m.name));
        const next=new Map(batches.map(m=>[m,0]));
        const expected=new T.Matrix4(), actual=new T.Matrix4();
        function match(batch,matrix) {
          const slot=next.get(batch);
          if (!batch.visible || slot>=batch.count) throw Error('Missing '+batch.name);
          batch.getMatrixAt(slot,actual);
          if (!actual.elements.every((v,i)=>Math.abs(v-matrix.elements[i])<0.0001))
            throw Error('Transform changed for '+batch.name+' '+slot+' '+JSON.stringify([actual.elements,matrix.elements]));
          next.set(batch,slot+1);
        }
        for (const o of pilot.group.children) {
          if (o.name.startsWith('Baggage train ') && o.visible) {
            o.updateMatrix();
            match(batches.find(m=>m.geometry===o.geometry),o.matrix);
            for (const light of o.children) {
              light.updateMatrix();
              const lamp=batches.find(m=>m.name.startsWith('trainBeacon') && m.material.color.equals(light.material.color));
              match(lamp,expected.multiplyMatrices(o.matrix,light.matrix));
            }
          } else if (o.name==='trainWheel' || o.name==='cartSteering') {
            const batch=batches.find(m=>m.name===o.name);
            for (let j=0;j<o.count;j++) {
              o.getMatrixAt(j,expected);
              match(batch,expected);
            }
          }
        }
        for (const [m,used] of next) if (used!==m.count || m.visible!==(used>0))
          throw Error('Stale instances in '+m.name);
      }
      for (const [view,eye,target] of [
        ['wide',[-175,260,360],[0,0,-35]], ['turn',[-179,14,-120],[-164,0.87,-134]]
      ]) {
        camera.position.set(...eye);
        camera.lookAt(...target);
        camera.updateMatrixWorld();
        frustum.setFromProjectionMatrix(projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
        // Match the shadow coverage used by the normal viewer at this distance.
        const center=new T.Vector3(target[0],0,target[2]);
        const reach=Math.max(60,camera.position.distanceTo(center)*0.75);
        sun.shadow.normalBias=Math.max(0.05,3.2*reach/sun.shadow.mapSize.x);
        Object.assign(sun.shadow.camera,{left:-reach,right:reach,top:reach,bottom:-reach,near:10,far:reach*6+400});
        sun.shadow.camera.updateProjectionMatrix();
        sun.target.position.copy(center);
        sun.target.updateMatrixWorld();
        sun.position.copy(center).addScaledVector(lightDir,reach*3+200);
        const variants=counts.map(make);
        if (compare) verify(variants[1],variants[3]);
        for (let k=0;k<128;k++) for (const i of order(k)) {
          const v=variants[i];
          v.group.visible=true;
          // Each timed pair gets its own current shadow map, then reuses it.
          for (const pass of ['shadow','ordinary']) {
            renderer.shadowMap.needsUpdate=pass==='shadow';
            const start=performance.now();
            v.update(1/30,(2*k+(pass==='ordinary'?1:0))/30);
            renderer.render(scene,camera);
            gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
            const ms=performance.now()-start;
            if (k>=8) v[pass].push(ms);
            if (k===8 && pass==='ordinary') {
              v.calls=renderer.info.render.calls;
              v.triangles=renderer.info.render.triangles;
            }
          }
          v.group.visible=false;
          v.check(k>=32);
          const visible=v.heads.filter(o=>frustum.containsPoint(o.position)).length;
          v.min=Math.min(v.min??v.n,visible);
          v.max=Math.max(v.max??0,visible);
        }
        if (view==='wide') {
          if (compare) {
            const pilot=variants[1], shared=variants[3];
            verify(pilot,shared);
            if (pilot.triangles!==shared.triangles || shared.calls>pilot.calls-100)
              throw Error('Unexpected geometry or draw count in wide view');
          }
          // 12,000 measured updates per configuration over two complete routes.
          for (let k=0;k<28;k++) for (const i of order(k)) {
            const v=variants[i], start=performance.now();
            for (let j=0;j<500;j++) v.update(1/30,(500*k+j)/30);
            if (k>=4) v.cpu.push((performance.now()-start)/500);
          }
          if (compare) for (const dt of [0,500,0.1,0.8,0.8,0.8,0.8,0.8,500]) {
            for (const i of [1,3]) variants[i].update(dt,0.2);
            verify(variants[1],variants[3]);
          }
        }
        for (const v of variants) {
          rows.push({view,version:v.base?'pilot':'shared',n:v.n,visible:[v.min,v.max],calls:v.calls,triangles:v.triangles,
            ordinary:stats(v.ordinary),shadow:stats(v.shadow),cpu:v.cpu.length?stats(v.cpu):undefined});
          scene.remove(v.group);
        }
      }
      return {gpu:ext && gl.getParameter(ext.UNMASKED_RENDERER_WEBGL),rows,glError:gl.getError()};
    },compare);
    assert.deepEqual(errors,[]);
    assert.equal(results.glError,0);
    console.log('1600x900, median and p95 milliseconds including GPU readback',results.gpu);
    console.table(results.rows);
    console.log(JSON.stringify(results));
  }
} finally {
  await browser.close();
}

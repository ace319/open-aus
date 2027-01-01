// After npm run build, serve dist locally. Use CHROME_PATH for a non-default browser.
// node tools/check-ramp-pilot.mjs http://127.0.0.1:8796 998148c
// Compare the two vehicle layers in the same full airport. Traffic is stepped
// explicitly, with live feeds and aircraft yielding disabled for repeatability.
import puppeteer from 'puppeteer-core';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const home = new URL(process.argv[2] || 'http://127.0.0.1:8796');
assert(['localhost','127.0.0.1'].includes(home.hostname));
const ref = process.argv[3] || '998148c';
assert(/^[a-f0-9]{7,40}$/i.test(ref));
const base = execFileSync('git',['show',ref+':airport/pieces/vehicles.js'],{encoding:'utf8'});
const pilot = readFileSync('airport/pieces/vehicles.js','utf8');
const desktop = readFileSync('dist/airport/desktop.js','utf8');
assert(desktop.startsWith(pilot),'Rebuild dist before testing');
const browser = await puppeteer.launch({
  headless:true, pipe:true, defaultViewport:{width:1600,height:900,deviceScaleFactor:1},
  executablePath:process.env.CHROME_PATH || (process.platform==='win32'
    ? 'C:/Program Files/Google/Chrome/Application/chrome.exe'
    : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
});
try {
  const page = (await browser.pages())[0], errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await page.setRequestInterception(true);
  page.on('request',r=>{
    if (!r.url().startsWith(home.origin+'/') || r.url().includes('/api/')) return r.respond({status:200,body:''});
    if (new URL(r.url()).pathname==='/airport/desktop.js') return r.respond({
      status:200, contentType:'application/javascript',
      body: desktop + '\n;{const build=AUS.pieces.vehicles.build; AUS.pieces.vehicles.build=ctx=>{window.vehicleCtx=ctx;return build(ctx)}}'
    });
    return r.continue();
  });
  await page.goto(home.origin+'/airport/?flights=explore&quality=full&view=home&traffic=0',{waitUntil:'domcontentloaded'});
  await page.waitForFunction(()=>window.__ready && __ready.pieces.horizon==='ok',{timeout:120000});
  await page.addScriptTag({content:base+'\nwindow.baseBuild=AUS.pieces.vehicles.build;'});
  await page.addScriptTag({content:pilot});
  const result = await page.evaluate(()=>{
    const {scene,renderer,THREE:T}=__debug, ctx=window.vehicleCtx;
    if (!ctx || !AUS.fleet?.ready) throw Error('Need desktop vehicle and car layers');
    ctx.group.visible=false;
    // Reuse the atlas and car slots. Each version needs its own geometry cache
    // and traffic clocks so that stepping one does not also advance the other.
    const variants=[window.baseBuild,AUS.pieces.vehicles.build].map(build=>{
      const group=new T.Group(), kit={...ctx.kit,vehicleAssets:{...ctx.kit.vehicleAssets,geos:{}}};
      delete AUS.fleet.roadFlow;
      const {update}=build({...ctx,group,kit});
      scene.add(group);
      group.visible=false;
      return {group,update,lavTriangles:kit.vehicleAssets.geos.lav.attributes.position.count/3};
    });
    const lane=AUS.steer.road(ctx.kit.offset(AUS.vehiclesPlan.routes.ring,-1.9),6.2);
    const gl=renderer.getContext(), debug=gl.getExtension('WEBGL_debug_renderer_info'), pixel=new Uint8Array(4);
    const camera=new T.PerspectiveCamera(39,16/9,0.1,9000);
    renderer.setPixelRatio(1);
    renderer.setSize(1600,900,false);
    AUS.aircraftNear=null;
    function frame(i) {
      variants[0].group.visible=i===0;
      variants[1].group.visible=i===1;
      renderer.render(scene,camera);
      // Wait for the GPU. Timings include readback and are not browser FPS.
      gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);
    }
    const results=[];
    for (const [view,eye,target] of [
      ['wide',[-175,260,360],[0,0,-35]], ['turn',[-179,14,-120],[-164,0.87,-134]]
    ]) {
      camera.position.set(...eye);
      camera.lookAt(...target);
      const samples=[[],[]];
      const counts=variants.map((v,i)=>{
        v.update(500,0); // wrap all routes before seeking to the same bend
        v.update(lane.when(218),0);
        frame(i);
        const {calls,triangles}=renderer.info.render;
        return {calls,triangles};
      });
      for (let k=0;k<130;k++) for (const i of k%2?[1,0]:[0,1]) {
        const start=performance.now();
        variants[i].update(1/30,k/30);
        frame(i);
        if (k>=10) samples[i].push(performance.now()-start);
      }
      results.push({view,counts,samples});
    }
    const samples=[[],[]];
    for (let k=0;k<22;k++) for (const i of k%2?[1,0]:[0,1]) {
      const start=performance.now();
      for (let n=0;n<500;n++) variants[i].update(1/30,n/30);
      if (k>=2) samples[i].push((performance.now()-start)/500);
    }
    results.push({view:'vehicle update only',samples});
    return {gpu:debug && gl.getParameter(debug.UNMASKED_RENDERER_WEBGL),results,
      lavTriangles:variants.map(v=>v.lavTriangles),glError:gl.getError()};
  });
  assert.deepEqual(errors,[]);
  assert.equal(result.glError,0);
  console.log(result.gpu,'1600x900, lavatory triangles',result.lavTriangles);
  for (const {view,counts,samples} of result.results) {
    for (const [i,a] of samples.entries()) {
      a.sort((x,y)=>x-y);
      const median=(a[a.length/2-1]+a[a.length/2])/2, p95=a[Math.ceil(a.length*.95)-1];
      console.log(view,i?'pilot':ref,median.toFixed(4),'ms median',p95.toFixed(4),'ms p95',counts?.[i] || '');
    }
    if (counts) assert.ok(counts[1].calls<=counts[0].calls+2,'Unexpected draw calls');
  }
} finally {
  await browser.close();
}

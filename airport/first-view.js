// First level of detail for the home camera. Use the same WebGL canvas,
// coordinate system and OrbitControls throughout the airport build.
(() => {
  const url = new URL(location.href), q = url.searchParams;
  // Old bookmarks should neither select a data source nor pass it to other links.
  if (window.AUS.live.hosted && q.has('flights')) {
    q.delete('flights');
    history.replaceState(history.state,'',url);
  }
  if (window.AUS.live.automatic(q)) window.AUS.report = window.AUS.live.firstReport();
  if (['view','pick','dev','introAt','only','hide','look','pos','scene'].some(k => q.has(k)) || q.get('intro') === '1') return;
  const AUS = window.AUS;
  AUS.report?.then(({data})=>{
    if(data?.aircraft.length && !document.getElementById('ui')) AUS.attachFlights=AUS.live.flightControls(data);
  });
  AUS.preparePaint = (url,kit) => {
    if (!window.Worker || !window.OffscreenCanvas || location.protocol==='file:') return null;
    const results = new Map(), pending = new Map();
    const layers = ['markings','ground'];
    let worker, timer;
    const stop = () => {
      clearTimeout(timer);
      worker?.terminate();
      for (const resolve of pending.values()) resolve(null);
      pending.clear();
    };
    function* textures(obj) {
      for (const [key,v] of Object.entries(obj)) {
        if (v.image) yield [obj, key, v];
        else if (!Array.isArray(v)) yield* textures(v);
      }
    }
    // Do not transfer a whole field of bitmaps into a moving camera frame.
    // Each layer requests its finished paint when it is ready to use it.
    for (const layer of layers) {
      const ready = new Promise(resolve => pending.set(layer, resolve));
      results.set(layer, async yieldFrame => {
        try {
          if (pending.has(layer)) {
            // The homepage can stay open indefinitely before the first request.
            timer = setTimeout(stop, 30000);
            worker.postMessage({request:layer});
          }
          const paint = await ready;
          if (!paint) return null;
          let start = performance.now();
          for (const [obj, key, {image, options}] of textures(paint)) {
            obj[key] = kit.canvasTexture(image.width, image.height, g => g.drawImage(image, 0, 0), options);
            image.close();
            if (performance.now() - start > 5) {
              await yieldFrame();
              start = performance.now();
            }
          }
          return paint;
        } catch (error) {
          console.warn('Painting on main thread', error);
          return null;
        }
      });
    }
    try {
      const scripts=(AUS.paintSources || ['data.js','kit.js','pieces/markings.js','pieces/ground.js'].map(path=>
        document.querySelector('script[src^="'+path+'"]').src)).map(src=>new URL(src,document.baseURI).href);
      worker = new Worker(url);
      worker.onerror = e => { console.warn('Painting on main thread',e.message); stop(); };
      worker.onmessageerror = stop;
      worker.onmessage = ({data:{layer,paint}}) => {
        try {
          clearTimeout(timer);
          pending.get(layer)(paint);
          pending.delete(layer);
          if (!pending.size) stop();
        } catch (error) { console.warn(error); stop(); }
      };
      worker.postMessage({scripts,layers});
    } catch (error) { stop(); }
    return results;
  };
  let begin;
  const detailed = new Promise(resolve => { begin = resolve; });
  AUS.begin = begin;
  window.startAUS(async ctx => {
    if (!ctx.software && !['departures','snapshot','operations'].includes(q.get('flights'))) {
      try { ctx.opening = await open(ctx); }
      catch (error) { console.warn('Continuing with detailed airport', error); }
    }
    const build = await detailed;
    if (!ctx.stopped()) await build(ctx);
  });

  async function open({THREE:T, OrbitControls, renderer, canvas, stopped}) {
    const data = AUS.data, scene = new T.Scene();
    const camera = new T.PerspectiveCamera(30,1,1,20000);
    const controls = new OrbitControls(camera,canvas);
    controls.maxPolarAngle = Math.PI / 2 - .01;
    controls.minDistance = 25;
    controls.maxDistance = 5000;
    controls.screenSpacePanning = false;
    const tall = innerWidth / innerHeight < .8;
    camera.position.set(...(tall ? [420,210,250] : [174,372,611]));
    controls.target.set(...(tall ? [-430,0,-10] : [-326,1,-14]));

    // Direct links to Activity and pinned flights need their controls immediately.
    const arrive = q.get('arrival') !== '0' && q.get('hud') !== '0' &&
      q.get('activity') !== '1' && !q.has('pin') && !matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (arrive) {
      camera.position.set(...(tall ? [920,370,580] : [730,259,705]));
      controls.target.set(...(tall ? [-360,0,-15] : [-206,0,0]));
    }
    const from = camera.position.clone();
    controls.update();
    const solar=AUS.solar.position(Date.now());
    const light=T.MathUtils.smoothstep(solar.elevation,-8,9);
    const horizon=new T.Color(0x293752).lerp(new T.Color(0xcfdff1),light);
    scene.background = horizon;
    scene.fog = new T.FogExp2(horizon,.00042);
    const sun = new T.DirectionalLight(0xffe2bb,2.1);
    sun.position.set(solar.x,Math.max(.1,solar.y),solar.z);
    sun.intensity*=T.MathUtils.smoothstep(solar.elevation,-.8,12);
    const hemi=new T.HemisphereLight(0x92b6ff,0x787ca0,.52+1.28*light);
    hemi.color.lerp(new T.Color(0xfff6ed),light);
    hemi.groundColor.lerp(new T.Color(0xa4988c),light);
    scene.add(sun,hemi);
    const materials = new Map();
    const layers = {};
    let parentGroup;
    function layer(name) {
      parentGroup=layers[name]=new T.Group();
      scene.add(parentGroup);
    }
    layer('ground');
    // Flat diagram colors belong to preview layers only.
    const palette = {
      0x889053:0x6fa9a0, 0x898681:0x90aaa7, 0xb4afa6:0xc5d2ca, 0x696865:0x426475,
      0x999590:0x829c9e, 0xffc345:0xffc458, 0xfac766:0xffb755, 0x857e76:0x547686,
      0xc4bdb0:0xcbd9d9, 0x82766e:0x719299, 0x415366:0x25475d, 0xe5e0d8:0xfff7dd
    };
    const Material = arrive ? T.MeshBasicMaterial : T.MeshLambertMaterial;
    function add(geometry, color, parent=parentGroup) {
      if (arrive) color = palette[color] ?? color;
      if (!materials.has(color)) materials.set(color,new Material({color,side:T.DoubleSide,toneMapped:false}));
      const mesh = new T.Mesh(geometry,materials.get(color));
      parent.add(mesh);
      return mesh;
    }
    const box = new T.BoxGeometry();
    function block(x,y,z,w,h,d,color,angle=0,parent) {
      const m=add(box,color,parent);
      m.position.set(x,y,z);
      m.scale.set(w,h,d);
      m.rotation.y=angle;
    }
    function outline(points,base,h,color) {
      const path = new T.Shape(points.map(([x,z])=>new T.Vector2(x,-z)));
      const geo = h ? new T.ExtrudeGeometry(path,{depth:h,bevelEnabled:false}) : new T.ShapeGeometry(path);
      const mesh=add(geo,color);
      mesh.rotation.x=-Math.PI/2;
      mesh.position.y=base;
    }
    function strip(line,y,width,height,color) {
      for(let i=1;i<line.length;i++){
        const [x,z]=line[i-1], [u,v]=line[i];
        block((x+u)/2,y,(z+v)/2,Math.hypot(u-x,v-z)+.1,height,width,color,Math.atan2(z-v,u-x));
      }
    }
    block(0,-1,0,18000,1,18000,0x889053);
    block(-410,-.25,-60,1420,.4,550,0x898681);
    for(const poly of data.aprons) outline(poly,0,0,0xb4afa6);
    for(const {p} of data.roads) strip(p,.1,6,.1,0x696865);
    for(const {p} of data.taxiways) {
      strip(p,.25,23,.1,0x999590);
      strip(p,.45,.55,.1,0xffc345);
    }
    for(const {p} of data.stands) strip(p,.5,.32,.1,0xfac766);
    for(const {p} of data.runways) strip(p,.6,46,.1,0x696865);
    layer('landside');
    for(const {p,h} of data.buildings) {
      outline(p,0,h||15,0x857e76);
      outline(p,h||15,.5,0xc4bdb0);
    }
    layer('terminal');
    for(const ring of data.terminal) {
      outline(ring,0,6,0x82766e);
      outline(ring,6,7,0x415366);
      outline(ring,13,3,0x82766e);
      outline(ring,16,.9,0xe5e0d8);
    }
    layer('bridges');
    for(const line of data.bridges) {
      strip(line,5,3,3,0xe1ded6);
      const [x,z]=line.at(-1);
      block(x,3,z,4,6,4,0xb4b1aa);
    }
    let dirty=false, moved=false, closed=false, responded=false, activeUntil=0;
    function render(){
      dirty=false;
      if(closed || stopped()) return;
      renderer.render(scene,camera);
      if(moved && !responded) {
        responded=true;
        requestAnimationFrame(()=>performance.mark('aus-first-orbit'));
      }
    }
    function redraw(){
      if(!dirty) { dirty=true; requestAnimationFrame(render); }
    }
    function resize(){
      const aspect=innerWidth/Math.max(1,innerHeight);
      camera.aspect=aspect;
      camera.fov=tall?40:T.MathUtils.radToDeg(2*Math.atan(.5/Math.max(1.04,Math.min(1.9,aspect))));
      camera.updateProjectionMatrix();
      renderer.setDrawingBufferSize(innerWidth,innerHeight,Math.min(1,1536/Math.max(innerWidth,innerHeight)));
    }
    function onResize(){ resize(); redraw(); }
    controls.addEventListener('change',()=>{
      moved=true;
      activeUntil=performance.now()+80;
      redraw();
    });
    window.addEventListener('resize',onResize);
    resize();
    // If the full controls arrive promptly, draw once with the aircraft included.
    // Otherwise keep the airport navigable during a slow feed or script fetch.
    const previewTimer=setTimeout(render,150);
    const veil=document.getElementById('veil');
    veil.querySelector('.sub').textContent='Drag to orbit · Scroll to zoom';
    veil.classList.add('exploring');
    return {
      approach:arrive?{from,at:controls.target.clone(),layers}:null,
      get interacting() { return performance.now()<activeUntil; },
      // Keep these groups in the real scene until each replacement is ready.
      handoff(target) {
        closed=true;
        clearTimeout(previewTimer);
        window.removeEventListener('resize',onResize);
        controls.dispose();
        for(const group of Object.values(layers)) target.add(group);
        return moved || arrive ? {position:camera.position.clone(),target:controls.target.clone(),moved} : null;
      },
      replace(name) {
        if(layers[name]) layers[name].visible=false;
      },
      aircraft(p) {
        const plane=new T.Group(), length=p.spec.length;
        const body=new T.SphereGeometry(1,12,8);
        const part=(geometry,color,parent)=>{
          const mesh=new T.Mesh(geometry,new T.MeshLambertMaterial({color,side:T.DoubleSide,toneMapped:false}));
          parent.add(mesh);
          return mesh;
        };
        const paint = {southwest:0x284594,delta:0x243756,american:0xb0bcc6,united:0x285dad}[p.livery]||0x667d96;
        const m=part(body,p.spec.liveries[p.special]?.base || (p.livery==='southwest'?paint:0xf2eee6),plane);
        m.scale.set(length/2,2,2);
        m.position.x=p.spec.origin-length/2;
        for (const wing of [p.spec.wing.stations,p.spec.stabilizer||[]]) {
          for(const sign of [-1,1]) for(let i=1;i<wing.length;i++){
            const a=wing[i-1], b=wing[i];
            const shape=new T.Shape([a,b].map(s=>new T.Vector2(p.spec.origin-s.s,s.z*sign))
              .concat([b,a].map(s=>new T.Vector2(p.spec.origin-s.s-s.c,s.z*sign))));
            const surface=part(new T.ShapeGeometry(shape),0xc1c6cb,plane);
            surface.rotation.x=-Math.PI/2;
            surface.position.y=wing===p.spec.stabilizer?1:-.7;
          }
        }
        const fin=part(new T.ShapeGeometry(new T.Shape([
          new T.Vector2(0,0),new T.Vector2(6,0),new T.Vector2(1,8),new T.Vector2(-1,8)
        ])),paint,plane);
        fin.position.x=p.spec.origin-length+2;
        return plane;
      },
      finish() {
        const geos=new Set();
        for(const layer of Object.values(layers)){
          layer.removeFromParent();
          layer.traverse(o=>{if(o.geometry)geos.add(o.geometry)});
        }
        for(const g of geos)g.dispose();
        for(const m of materials.values()){ m.map?.dispose(); m.dispose(); }
      }
    };
  }
})();

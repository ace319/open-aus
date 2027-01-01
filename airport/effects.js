// Exterior effects for the airport. Light switches are inferred from the
// displayed flight phase. Neither ADS-B nor the schedule reports them.
(() => {
  const AUS=window.AUS;
  const presets={
    clear:{clouds:[],visib:10,wdir:160,wspd:5},
    overcast:{clouds:[{cover:'OVC',base:1800}],visib:7,wdir:190,wspd:9},
    rain:{clouds:[{cover:'OVC',base:900}],visib:2,wdir:135,wspd:13,wxString:'RA'},
    heavy:{clouds:[{cover:'OVC',base:500}],visib:1,wdir:300,wspd:21,wxString:'+RA'},
    fog:{clouds:[{cover:'VV',base:150}],visib:0.25,wdir:170,wspd:2,wxString:'FG'},
    snow:{clouds:[{cover:'OVC',base:700}],visib:1.5,wdir:350,wspd:8,wxString:'SN'}
  };
  function conditions(report){
    const code=(report?.wxString || report?.rawOb || '').split(/\s+(?:RMK|TEMPO|BECMG)\b/)[0];
    const wx=code.split(/\s+/).find(s=>/^[-+]?(?:SH|TS|FZ)?(?:RA|DZ|SN|SG|PL|GR|GS)+$/.test(s)) || '';
    const snow=/SN|SG/.test(wx) && !/RA/.test(wx);
    const density=!wx?0:wx.startsWith('+')?1:wx.startsWith('-')||wx.includes('DZ') ? .31 : .63;
    const label=/TS/.test(wx) ? 'Thunderstorms' : snow ? 'Snow' : /DZ/.test(wx) ? 'Drizzle' :
      /RA/.test(wx) ? (density===1 ? 'Heavy rain' : 'Rain') : /\bFG\b/.test(code) ? 'Fog' : '';
    const wind=(Number.isFinite(report?.wdir)?report.wdir:0)*Math.PI/180;
    const speed=Math.min(16,(report?.wspd||0)*.5144)*(snow ? .85 : .55);
    const miles=parseFloat(report?.visib);
    return {label,snow,density,dx:-Math.sin(wind)*speed,dz:Math.cos(wind)*speed,
      haze:Number.isFinite(miles)?Math.max(1,Math.min(14,5/Math.max(.25,miles))):1};
  }
  // The pose is in metres above the field. Use the cockpit's 542 ft datum
  // for the 10,000 ft landing-light convention (FAA AIM 4-3-24).
  const landingLimit=(10000-542)*.3048;
  function onRunway(p){
    if(!Number.isFinite(p.x) || !Number.isFinite(p.z))return false;
    return AUS.field.runways.some(({p:line,width})=>{
      const [x,z]=line[0], [endX,endZ]=line.at(-1), dx=endX-x,dz=endZ-z;
      const along=(p.x-x)*dx+(p.z-z)*dz, length2=dx*dx+dz*dz;
      return along>=0 && along<=length2 &&
        Math.abs((p.x-x)*dz-(p.z-z)*dx)<=width/2*Math.sqrt(length2);
    });
  }
  function switches(plane){
    const p=plane.pose,phase=p?.phase||'';
    const parked=plane.parked || !p || plane.flight?.row?.inferredGate ||
      (plane.flight?.gate && phase==='Stopped on ground') || /^At Gate|^Parked/.test(phase);
    if(parked)return null;
    const push=/pushback/i.test(phase);
    const flight=p.height>0 || /^(Takeoff|Cleared for takeoff|Rotating|Landing|Ground roll|Climbing|Final approach|Airborne)/.test(phase);
    const lineup=phase.startsWith('Lining up');
    // Live crossings can have only a generic taxi phase. Keep the strobes
    // through the runway exit, then switch back to ordinary taxi lighting.
    const runway=!flight && !lineup && !push && !p.tug && onRunway(p);
    const moving=p.speed>.5;
    return {beacon:p.engine!==0 || push || phase==='Starting engines',
      strobe:flight || lineup || runway,
      landing:(flight || (runway && moving)) && (p.height||0)<landingLimit,
      taxi:!flight && !p.tug && !push && (lineup || moving)};
  }

  // A single depth-tested batch for all aircraft. Keep tiny sources
  // legible from the tower without scaling the aircraft's physical meshes.
  function lamps(T,scene,renderer){
    const geo=new T.BufferGeometry(), positions=new T.BufferAttribute(new Float32Array(2048*3),3),
      colors=new T.BufferAttribute(new Float32Array(2048*4),4);
    geo.setAttribute('position',positions);geo.setAttribute('lamp',colors);
    const material=new T.ShaderMaterial({
      // A bright sky washes out purely additive colored lamps. Give the
      // lens a small opaque core and add only its halo over the background.
      transparent:true,depthWrite:false,blending:T.CustomBlending,
      blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,toneMapped:false,
      uniforms:{pixels:{value:1},mist:{value:0}},
      vertexShader:`
        #include <common>
        #include <logdepthbuf_pars_vertex>
        attribute vec4 lamp;
        uniform float pixels, mist;
        varying vec4 radiance;
        void main(){
          vec4 v=modelViewMatrix*vec4(position,1.);
          float d=max(1.,-v.z);
          gl_Position=projectionMatrix*v;
          gl_PointSize=pixels*clamp(6.+600./d,6.,42.)*lamp.w;
          radiance=vec4(lamp.rgb,1.)*exp(-pow(d*mist*.72,2.));
          #include <logdepthbuf_vertex>
        }`,
      fragmentShader:`
        #include <logdepthbuf_pars_fragment>
        varying vec4 radiance;
        void main(){
          #include <logdepthbuf_fragment>
          vec2 p=gl_PointCoord*2.-1.;
          float r=dot(p,p);
          float core=exp(-r*75.);
          gl_FragColor=vec4(radiance.rgb*(core+.25*exp(-r*6.)),radiance.a*core);
        }`
    });
    const lights=new T.Points(geo,material);
    lights.frustumCulled=false;lights.name='Aircraft running lights';lights.renderOrder=4;
    scene.add(lights);
    const point=new T.Vector3(), localEye=new T.Vector3(), inverse=new T.Matrix4();
    const sector=110*Math.PI/180, overlap=3*Math.PI/180;
    const red=[1,.035,.018],green=[.02,1,.36],white=[1,.97,.86];
    // Place navigation lamps just ahead of the leading edge. In particular,
    // the swept winglets can obscure a point embedded in the wing skin.
    const tips=new WeakMap();
    function wingtip(spec,z){
      if(!tips.has(spec)){
        const stations=spec.wing.stations;
        const tip=stations.reduce((a,b)=>Math.abs(a.z-z)<Math.abs(b.z-z)?a:b);
        tips.set(spec,tip);
      }
      return tips.get(spec);
    }
    let n=0;
    function emit(plane,s,y,z,color,size){
      if(n>=positions.count || size<.1)return;
      point.set(plane.spec.origin-s,y,z).applyMatrix4(plane.group.matrixWorld);
      positions.setXYZ(n,point.x,point.y,point.z);
      colors.setXYZW(n++,...color,size);
    }
    return (planes,camera,time,still)=>{
      n=0;
      for(const plane of planes){
        if(!plane.group.visible || !plane.spec)continue;
        const state=switches(plane), spec=plane.spec;
        if(!state)continue;
        plane.group.updateWorldMatrix(true,false);
        localEye.copy(camera.position).applyMatrix4(inverse.copy(plane.group.matrixWorld).invert()).normalize();
        const ahead=localEye.x, bearing=Math.atan2(localEye.z,localEye.x);
        const t=time+plane.group.id*.371;
        const beacon=state.beacon && (still || t%1.18<.17);
        const strobe=state.strobe && !still && t%1.04<.115;
        for(const [,s,y,z] of spec.lights || []){
          if(z){
            const tip=wingtip(spec,Math.abs(z));
            // Local +Z is starboard. Red and green stay steady through a
            // white flash and give way to the white aft light past 110°.
            const side=Math.sign(z);
            if(side*bearing>=-overlap && side*bearing<=sector)
              emit(plane,tip.s-.12,tip.y+.04,side*tip.z,z>0?green:red,1.7);
            if(strobe)emit(plane,tip.s-.08,tip.y+.15,side*tip.z,white,2.7);
          }else if(beacon)emit(plane,s,y+Math.sign(y)*.14,0,red,still?1:2.15);
        }
        const tail=spec.fin?.at(-1);
        if(tail && Math.abs(bearing)>sector)emit(plane,tail.s+tail.c,tail.y,0,white,1.25);
        if(ahead<=0)continue;
        if(state.landing){
          const root=spec.wing.stations[1];
          for(const side of [-1,1])emit(plane,root.s-.17,root.y,side*(root.z+.28),white,1.45+ahead*1.7);
        }
        if(state.taxi){
          const nose=spec.gear[0];
          emit(plane,nose.s-.21,spec.ground+nose.r+.54,0,white,1.3+ahead*.84);
        }
      }
      lights.visible=n>0;
      geo.setDrawRange(0,n);
      if(!n)return;
      positions.needsUpdate=colors.needsUpdate=true;
      material.uniforms.pixels.value=renderer.getPixelRatio();
      material.uniforms.mist.value=scene.fog?.density||0;
    };
  }

  // Wrap a world-space volume around the camera. Both ends of a streak
  // wrap together to avoid long diagonal lines when crossing its boundary.
  function precipitation(T,scene,lite){
    const count=lite?2600:6400, rng=AUS.util.rand(824);
    const seeds=Float32Array.from({length:3*count},()=>rng()*60);
    const xyz=new T.BufferAttribute(new Float32Array(count*6),3);
    const geo=new T.BufferGeometry();
    geo.setAttribute('position',xyz);
    const rain=new T.LineSegments(geo,new T.LineBasicMaterial({
      color:0xd3e7ff,transparent:true,depthWrite:false,opacity:.35,toneMapped:false
    }));
    const flakes=new T.Points(geo,new T.PointsMaterial({
      color:0xffffff,size:.087,transparent:true,opacity:.78,depthWrite:false,toneMapped:false
    }));
    rain.name='Wind-driven rain';flakes.name='Snowfall';
    rain.frustumCulled=flakes.frustumCulled=rain.visible=flakes.visible=false;
    scene.add(rain,flakes);
    const wrap=(v,eye)=>v-60*Math.floor((v-eye+30)/60);
    return (state,eye,time)=>{
      rain.visible=!!state?.density&&!state.snow;
      flakes.visible=!!state?.density&&state.snow;
      if(!state?.density)return;
      const {snow,dx,dz,density}=state;
      const total=Math.floor(count*density), span=snow?1:2;
      rain.material.opacity=.18+density*.24;
      for(let i=0;i<total;i++){
        const j=3*i, dy=(snow?1.1:10)*(1+seeds[j]*.009);
        const x=wrap(seeds[j]+dx*time+(snow ? .42*Math.sin(i+time) : 0),eye.x);
        const y=wrap(seeds[j+1]-dy*time,eye.y);
        const z=wrap(seeds[j+2]+dz*time,eye.z);
        xyz.setXYZ(i*span,x,y,z);
        if(!snow)xyz.setXYZ(i*span+1,x+dx*.032,y-dy*.032,z+dz*.032);
      }
      geo.setDrawRange(0,total*span);
      xyz.needsUpdate=true;
    };
  }
  AUS.effects={presets,conditions,switches,lamps,precipitation};
})();

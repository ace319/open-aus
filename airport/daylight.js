// One sky draw. The weather texture holds only clouds, so the sun and the
// colour of the sky can move without repainting the cloud noise on the CPU.
window.AUS.daylight=function (T,scene,renderer,sun,hemi,direction,software,draw) {
  const {solar}=window.AUS;
  // A soft spread of apron floodlights in world space. Reuse the diffuse
  // pass so the pavement, bridges and aircraft all receive the same light.
  // No extra shadow maps or a separate point light for every stand.
  T.ShaderChunk.lights_fragment_end+=`
    #if defined(STANDARD) && NUM_DIR_LIGHTS > 0
      float apronPower=1.-smoothstep(0.,1.65,directionalLights[0].color.r);
      if(apronPower>0.){
        vec3 site=cameraPosition-vViewPosition*mat3(viewMatrix);
        vec2 ramp=abs(site.xz-vec2(-370.,9.));
        if(ramp.x<550. && ramp.y<270. && site.y<35.){
          float across=1.-smoothstep(420.,550.,ramp.x);
          float along=smoothstep(2.,61.,ramp.y)*(1.-smoothstep(76.,169.,ramp.y));
          float east=1.-smoothstep(65.,163.,length(site.xz-vec2(38.,13.)));
          float aim=.83+.17*cos(site.x*.149+site.z*.019)*cos(site.z*.045);
          float spill=max(across*along,east)*aim*(1.-smoothstep(8.,32.,site.y));
          reflectedLight.indirectDiffuse+=apronPower*spill*diffuseColor.rgb*vec3(.33,.293,.235);
        }
      }
    #endif
  `;
  const u={
    disk:{value:new T.Vector3()},clouds:{value:null},day:{value:0},twilight:{value:0},
    horizon:{value:new T.Color()},high:{value:new T.Color()},cover:{value:0}
  };
  const sky=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    depthWrite:false,depthTest:false,toneMapped:false,uniforms:u,
    vertexShader:`
      varying vec3 ray;
      void main(){
        vec2 scale=vec2(projectionMatrix[0].x,projectionMatrix[1].y);
        ray=vec3((position.xy+projectionMatrix[2].xy)/scale,-1.0)*mat3(viewMatrix);
        gl_Position=vec4(position.xy,1.,1.);
      }`,
    // Colours here are in display space, like the original canvas sky.
    fragmentShader:`
      varying vec3 ray;
      uniform vec3 disk, horizon, high;
      uniform float day, twilight, cover;
      uniform sampler2D clouds;
      void main(){
        vec3 d=normalize(ray);
        float y=max(0.,d.y);
        float nearSun=clamp(dot(d,disk),0.,1.);
        float rim=pow(nearSun,5.);
        float warm=twilight*(0.14+0.86*rim);
        vec3 color=mix(horizon,high,1.-exp(-3.9*y));
        color=mix(color,vec3(1.,.52,.255),warm*exp(-6.5*y));
        color+=vec3(.23,.063,.085)*warm*exp(-4.*y);
        float skyLight=smoothstep(-.026,.002,disk.y);
        float distanceToSun=length(d-disk);
        vec3 light=mix(vec3(1.,.61,.28),vec3(1.,.97,.87),smoothstep(.0,.25,disk.y));
        color+=light*skyLight*(.22*exp(-distanceToSun*6.)+.52*exp(-distanceToSun*40.));
        float edge=max(.0004,fwidth(distanceToSun));
        float disc=1.-smoothstep(.00465-edge,.00465+edge,distanceToSun);
        color+=vec3(.21,.31,.31)*disc*skyLight*smoothstep(-.001,.0004,d.y);
        vec2 uv=vec2(.5+atan(d.z,d.x)/6.2831853,.5+asin(clamp(d.y,-1.,1.))/3.14159265);
        if(day<.3 && y>.03){
          vec2 s=uv*vec2(650.,325.);
          vec3 p=fract(floor(s).xyx*vec3(.1031,.1030,.0973));
          p+=dot(p,p.yzx+33.33);
          float seed=fract((p.x+p.y)*p.z);
          vec2 f=fract(s)-vec2(.5);
          float star=smoothstep(.986,1.,seed)*exp(-dot(f,f)*58.);
          color+=vec3(.66,.76,1.)*star*smoothstep(.03,.3,y)*(1.-smoothstep(0.,.3,day));
        }
        vec4 c=texture2D(clouds,uv);
        vec3 tint=mix(vec3(.13,.18,.29),vec3(.93,.96,1.),day);
        tint=mix(tint,vec3(1.,.56,.38),warm*.78);
        vec3 cloud=tint*(.54+.54*c.r+.12*rim);
        float cloudAmount=clamp(c.a+cover*smoothstep(0.,.3,y),0.,1.);
        color=mix(color,cloud,cloudAmount);
        float transmission=1.-smoothstep(.46,.92,cloudAmount+cover*.66);
        color=mix(color,vec3(1.,1.,.93),disc*transmission*skyLight*smoothstep(-.001,.0004,d.y));
        gl_FragColor=vec4(color,1.);
      }`
  }));
  sky.name='Austin sky'; sky.renderOrder=-1000; sky.frustumCulled=false;
  scene.add(sky);

  // A small environment map handles glossy windows and metal. Refresh it
  // only on a visible change of sky colour, never at the traffic frame rate.
  let reflection, lastBand, timer, ready=false;
  function reflections(){
    const band=Math.round(u.day.value*18)+32*Math.round(u.twilight.value*5);
    if(software || !ready || band===lastBand) return;
    lastBand=band;
    const c=document.createElement('canvas');
    c.width=256; c.height=128;
    const g=c.getContext('2d'), grad=g.createLinearGradient(0,0,0,128);
    const rgb=color=>'#'+color.getHexString(T.LinearSRGBColorSpace);
    grad.addColorStop(0,rgb(u.high.value));
    grad.addColorStop(.48,rgb(u.horizon.value));
    grad.addColorStop(.57,rgb(u.horizon.value.clone().multiplyScalar(.53)));
    grad.addColorStop(1,'#10131c');
    g.fillStyle=grad; g.fillRect(0,0,256,128);
    const tex=new T.CanvasTexture(c), pmrem=new T.PMREMGenerator(renderer);
    tex.colorSpace=T.SRGBColorSpace;
    const target=pmrem.fromEquirectangular(tex);
    scene.environment=target.texture;
    reflection?.dispose(); reflection=target;
    tex.dispose(); pmrem.dispose();
  }
  const smooth=(a,b,v)=>T.MathUtils.smoothstep(v,a,b);
  function update(ms,drag=false){
    const state=solar.position(ms), {x,y,z,elevation:el}=state;
    const day=smooth(-8,9,el), warm=smooth(-10,-1,el)*(1-smooth(3,22,el));
    const direct=smooth(-.8,12,el);
    u.day.value=day;
    u.twilight.value=warm;
    u.disk.value.set(x,y+.0095*(1-smooth(-1,8,el)),z).normalize();
    u.high.value.setRGB(.024,.049,.12).lerp(new T.Color(.115,.335,.65),day);
    u.horizon.value.setRGB(.16,.215,.32).lerp(new T.Color(.808,.885,.963),day)
      .lerp(new T.Color(.845,.564,.539),warm*.56);
    scene.fog.color.copy(u.horizon.value).convertSRGBToLinear();
    document.body.classList.toggle('after-dark',el< -3);
    // Keep the projection of low-angle shadows bounded at the horizon.
    // The disc continues down, while direct lighting fades to zero.
    direction.set(x,Math.max(.105,y),z).normalize();
    const distance=sun.position.distanceTo(sun.target.position);
    sun.position.copy(sun.target.position).addScaledVector(direction,distance||1);
    sun.color.set(0xffa061).lerp(new T.Color(0xfff5e4),smooth(0,26,el));
    sun.intensity=direct*3.35*(1-u.cover.value*.65);
    hemi.color.set(0x92b6ff).lerp(new T.Color(0xc4d8fb),day);
    hemi.groundColor.set(0x787ca0).lerp(new T.Color(0xb5a291),day);
    hemi.intensity=.62+.47*day;
    // The light fixtures already share one point cloud.
    const lights=scene.getObjectByName('Taxiway halos');
    if(lights) lights.material.size=3+4*(1-day);
    renderer.shadowMap.needsUpdate=true;
    clearTimeout(timer);
    if(drag) timer=setTimeout(()=>{reflections();draw();},160);
    else reflections();
    return state;
  }
  function weather(texture,report){
    u.clouds.value?.dispose();
    u.clouds.value=texture;
    u.cover.value=Math.max(0,...(report?.clouds||[]).map(c=>({BKN:.24,OVC:.8,VV:.9})[c.cover]||0));
    ready=true;
  }
  return {update,weather};
};

// Build a separate ID pass with shared geometry. Leave live materials, lights,
// transforms and visibility alone. Compare the aircraft alone to the same
// silhouette with the other stands, terminal and bridges in the depth buffer.
export function installProbe(live=false){
  const {THREE:T,renderer,groups,ui}=__debug;
  // Reduced motion can throttle the viewer below the browser animation clock.
  // Wait for a real scene submission before capturing a new pose.
  const render=renderer.render;
  window.drawCount=0;
  renderer.render=function(world,...args){
    const result=render.call(this,world,...args);
    if(world===__debug.scene) window.drawCount++;
    return result;
  };
  window.afterDraw=async before=>{
    const start=performance.now();
    while(window.drawCount===before){
      if(performance.now()-start>8000) throw Error('Viewer did not render the requested pose');
      await new Promise(requestAnimationFrame);
    }
    for(let i=0;i<3;i++) await new Promise(requestAnimationFrame);
  };
  const scene=new T.Scene(), planes=new Map(), target=new T.WebGLRenderTarget(400,225);
  const pixels=new Uint8Array(400*225*4);
  const labels=['background'];
  function copy(root,label){
    const id=labels.push(label)-1;
    const group=new T.Group();
    const material=new T.MeshBasicMaterial({color:new T.Color(id/255,0,0),toneMapped:false});
    root.updateWorldMatrix(true,true);
    root.traverseVisible(m=>{
      if(!m.isMesh || m.material?.visible===false || m.material?.opacity===0) return;
      const mesh=m.isInstancedMesh?new T.InstancedMesh(m.geometry,material,m.count):new T.Mesh(m.geometry,material);
      if(m.isInstancedMesh) mesh.instanceMatrix=m.instanceMatrix;
      mesh.matrixAutoUpdate=false;
      mesh.matrix.copy(m.matrixWorld);
      group.add(mesh);
    });
    scene.add(group);
    return {id,group};
  }
  copy(groups.terminal,'terminal');
  copy(groups.bridges,'bridges');
  copy(groups.vehicles,'vehicles');
  for(const it of ui.items.filter(i=>i.group && i.gate && (live || !i.motion)))
    planes.set('gate-'+it.gate,copy(it.group,'gate-'+it.gate));
  scene.background=new T.Color(0);
  window.visibilityAtGate=(id)=>{
    const {camera}=__debug, selected=planes.get(id), old=renderer.getRenderTarget();
    const mask=[], covered={};
    try {
      renderer.setRenderTarget(target);
      for(const obj of scene.children) obj.visible=obj===selected.group;
      const draw=()=>{
        renderer.render(scene,camera);
        renderer.readRenderTargetPixels(target,0,0,400,225,pixels);
      };
      draw();
      for(let i=0;i<pixels.length;i+=4) if(pixels[i]===selected.id) mask.push(i);
      for(const obj of scene.children) obj.visible=true;
      draw();
      for(const i of mask) if(pixels[i]!==selected.id){
        const label=labels[pixels[i]]||'unknown';
        covered[label]=(covered[label]||0)+1;
      }
    } finally {renderer.setRenderTarget(old);}
    const total=Object.values(covered).reduce((a,b)=>a+b,0);
    return {samples:mask.length,blocked:mask.length?Math.round(1000*total/mask.length)/10:null,covered};
  };
  return {field:AUS.field.gates,occupied:[...planes.keys()],doors:AUS.terminal.doors.map(d=>d.ref),
    plans:AUS.bridgePlan.map(({ref,warnings,R,C,docked,site,yR})=>({ref,warnings,R,C,docked,link:site.link,width:site.linkW||2.2,yR,door:AUS.terminal.doors.find(d=>d.ref===ref)})),pieces:__ready.pieces};
}

export async function visit({plan,mode,retained=false,live=false}){
  const {ui,controls,camera,fly,THREE:T}=__debug;
  const before=window.drawCount;
  const id='gate-'+plan.ref;
  const plane=ui.items.find(i=>'gate-'+i.gate===id && (live || !i.motion));
  if(mode==='bridge'){
    if(ui.selectedGroup) document.querySelector('.ui-card .x').click();
    const [x,z]=plan.door.p, [nx,nz]=plan.door.out;
    fly({pos:[x+14*nx-11*nz,14,z+14*nz+11*nx],at:[x,plan.yR+1,z],fov:48},{snap:true});
  }else if(!retained){
    ui.select(plane.id,{snap:true});
    if(ui.selectedGroup!==plane.group) throw Error('Selection failed at '+id);
  }
  if(!retained) await window.afterDraw(before);
  camera.updateMatrixWorld();
  const pose={pos:camera.position.toArray(),at:controls.target.toArray(),fov:camera.fov};
  if(![...pose.pos,...pose.at,pose.fov].every(Number.isFinite)) throw Error('Invalid camera '+id);
  if(mode==='bridge') return {pose};
  const card=document.querySelector('.ui-card').getBoundingClientRect();
  const v=new T.Vector3();
  let margin=Infinity;
  plane.group.traverseVisible(mesh=>{
    if(!mesh.isMesh || mesh.isInstancedMesh) return;
    const p=mesh.geometry.attributes.position;
    for(let i=0;i<p.count;i++){
      v.fromBufferAttribute(p,i).applyMatrix4(mesh.matrixWorld).project(camera);
      const x=(1+v.x)*innerWidth/2, y=(1-v.y)*innerHeight/2;
      margin=Math.min(margin,x,(innerWidth<=640?innerWidth:card.left)-x,y,(innerWidth<=640?card.top:innerHeight)-y);
    }
  });
  return {pose,marginPx:Math.round(margin),...visibilityAtGate(id)};
}

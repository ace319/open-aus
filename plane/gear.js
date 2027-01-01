// Moving gear uses the airframe's actual axle stations, tyre sizes and leg tops.
// Local axes: +X forward, +Y up, +Z starboard. Only moving aircraft need a rig.
(() => {
  const Aircraft=window.Aircraft;
  const clamp=x=>Math.max(0,Math.min(1,x));
  const ease=x=>{x=clamp(x);return x*x*(3-2*x)};
  const halfPi=Math.PI/2;

  // Turn the nose wheel by the curvature at the main gear. At a crawl a
  // frame can cover only millimetres. Filter by time, not distance per frame.
  function taxiSteer(jet,yawStep,travel,dt){
    const previous=jet.steeringAngle||0;
    if(!dt) return previous;
    if(dt>=1 || !travel) return jet.steeringAngle=0;
    const gear=jet.spec.gear, wheelbase=gear.at(-1).s-gear[0].s;
    const angle=Math.atan(wheelbase*Math.sin(yawStep)/travel);
    const target=Math.max(-0.93,Math.min(0.93,angle));
    return jet.steeringAngle=previous+(target-previous)*(1-Math.exp(-dt/0.18));
  }

  function motion(progress,nose){
    // Clock runs from stowed to locked down. Reverse it to retract.
    const down=ease((progress-(nose?0.13:0.18))/(nose?0.63:0.65));
    const door=ease(progress/0.12)*(1-ease((progress-0.83)/0.17));
    return {down,door};
  }

  // Bottom of the lofted fuselage or wing fairing at this station and offset.
  // Evaluate only while building a rig, never in the frame loop.
  function underside(spec){
    const bottom=Aircraft.curve(spec.body.bottom), top=Aircraft.curve(spec.body.top);
    const width=Aircraft.curve(spec.body.half), f=spec.fairing;
    return (s,z)=>{
      const b=bottom(s), h=(top(s)-b)/2;
      let y=b+h*(1-Math.sqrt(Math.max(0,1-(z/width(s))**2)));
      if(f){
        const q=1-((s-f.s)/f.scale[0])**2-(z/f.scale[2])**2;
        if(q>0) y=Math.min(y,f.y-f.scale[1]*Math.sqrt(q));
      }
      return y;
    };
  }

  // Keep the outboard edges inside the curved sides, with clearance
  // between left and right trucks even on the narrow regional jets.
  function foldedOffset(spec,leg){
    const reach=leg.top-spec.ground-leg.r;
    const inner=Math.max(leg.r+0.12,Aircraft.curve(spec.body.half)(leg.s)*0.49);
    return Math.min(leg.z-reach,inner);
  }

  // The outboard 737 hubcaps and tyre sidewalls form part of the closed
  // fairing. Fit both faces to its curvature in one small static mesh, even
  // for aircraft first seen airborne without a moving rig.
  function wheelFaces(T,jet,progress,software=false){
    if(jet.spec.family!=='737') return;
    const show=progress<0.37;
    if(show && !jet.wheelFaces){
      const {spec}=jet, leg=spec.gear.at(-1), skin=underside(spec);
      const pos=[], rgb=[], steps=24, center=foldedOffset(spec,leg);
      for(const sign of [-1,1]){
        const point=(r,i)=>{
          const a=i*2*Math.PI/steps, s=leg.s-r*Math.cos(a);
          const z=center+r*Math.sin(a);
          return [spec.origin-s,skin(s,z)-0.018,sign*z];
        };
        let inner=0;
        for(const [fraction,color] of [[0.19,0x737e85],[0.55,0xc3cbd0],[0.62,0x616c76],[1,0x181b20]]){
          const outer=leg.r*fraction, c=new T.Color(color);
          for(let i=0;i<steps;i++){
            const a=point(inner,i), b=point(outer,i), d=point(outer,i+1);
            pos.push(...a,...b,...d);
            if(inner) pos.push(...a,...d,...point(inner,i+1));
          }
          while(rgb.length<pos.length) rgb.push(c.r,c.g,c.b);
          inner=outer;
        }
      }
      const geo=new T.BufferGeometry();
      geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));
      geo.setAttribute('color',new T.Float32BufferAttribute(rgb,3));
      geo.computeVertexNormals();
      jet.wheelFaces=new T.Mesh(geo,new T.MeshStandardMaterial({
        vertexColors:true,side:T.DoubleSide,color:software?0x45484d:0xffffff
      }));
      jet.wheelFaces.name='737 wheel faces';
      jet.group.add(jet.wheelFaces);
    }
    if(jet.wheelFaces){
      jet.wheelFaces.visible=show;
      jet.wheelFaces.position.y=0.12*ease((progress-0.25)/0.12);
    }
  }

  function gearRig(T,jet,software=false){
    const {spec,group}=jet;
    if(!spec.gear?.length || spec.gear.some(leg=>leg.fixed)) return null;
    const root=new T.Group(), parts=new T.Group(), legs=[];
    root.name='Landing gear';
    group.add(root);
    const belly=underside(spec);
    const metal=0xa3adb4,chrome=0xe2e8e8,shadow=0x343b43,skin=jet.livery?.belly||0xd6dadf;
    const node=(parent,x=0,y=0,z=0)=>{
      const o=new T.Object3D();
      parent.add(o);o.position.set(x,y,z);return o;
    };
    // Assemble the hinges off-scene, then batch cylinders, tyres and panels
    // by shape. A six-wheel truck costs the same draw calls as a single axle.
    const batches=new Map(), materials=new Map();
    const box=new T.BoxGeometry(), tube=new T.CylinderGeometry(1,1,1,software?8:16);
    function part(parent,geometry,color,x,y,z,w,h,d){
      const o=node(parent,x,y,z);
      o.scale.set(w,h,d);
      if(!batches.has(geometry)) batches.set(geometry,[]);
      batches.get(geometry).push({o,color});
      return o;
    }
    const disc=(parent,color,z,r,w)=>{const o=part(parent,tube,color,0,0,z,r,w,r);o.rotation.x=halfPi;return o};
    for(const leg of spec.gear){
      const {r,w,gap,top}=leg, nose=!leg.z, rad=leg.strut||0.1;
      const count=leg.axles||1, spacing=leg.axleGap||r*2.5;
      const length=top-spec.ground-r, x=spec.origin-leg.s;
      const exposed=!nose && spec.family==='737';
      const span=nose?length+2*r:spacing*(count-1)+2.18*r;
      const bayZ=nose?0:foldedOffset(spec,leg);
      // Fit the whole tyre, including the forward edge under a rising nose
      // and the outermost axle on long trucks, before any door starts closing.
      let stowed=top;
      if(nose){
        for(let i=0;i<=16;i++){
          const a=i*Math.PI/16;
          stowed=Math.max(stowed,belly(leg.s-length-r*Math.cos(a),gap+w/2)+r*Math.sin(a)+0.09);
        }
      }else{
        for(const end of [-1,1])
          stowed=Math.max(stowed,belly(leg.s+end*span/2,bayZ+r)+gap+w/2+0.12);
      }
      const tire=new T.TorusGeometry(r-w/2,w/2,software?5:12,software?10:28);
      for(const sign of nose?[0]:[-1,1]){
        const z=sign*leg.z, hinge=node(parts,x,top,z);
        const lower=node(hinge,0,-length), truck=node(lower);
        part(hinge,tube,metal,0,-length*0.3,0,rad,length*0.6,rad);
        part(hinge,tube,shadow,0,-length*0.58,0,rad*1.16,rad,rad*1.16);
        part(lower,tube,chrome,0,length*0.29,0,rad*0.72,length*0.58,rad*0.72);
        // A hinged torque link between the cylinder and the sliding piston.
        const links=[-1,1].map(()=>part(hinge,box,metal,0,0,0,rad*0.52,1,rad*0.66));
        if(count>1) part(truck,box,metal,0,0,0,spacing*(count-1),rad*1.7,rad*1.6);
        const wheels=[];
        for(let i=0;i<count;i++){
          const ax=node(truck,(i-(count-1)/2)*spacing);
          disc(ax,metal,0,rad*0.78,gap*2);
          for(const side of [-1,1]){
            const wheel=node(ax,0,0,side*gap), hub=r-w*0.78;
            wheels.push(wheel);
            part(wheel,tire,0x17191c,0,0,0,1,1,1);
            disc(wheel,metal,0,hub,w*0.86);
            disc(wheel,shadow,side*w*0.44,hub*0.81,w*0.04);
            disc(wheel,chrome,side*w*0.47,hub*0.32,w*0.1);
            if(!software) for(let j=0;j<5;j++){
              const a=2*Math.PI*j/5;
              part(wheel,box,metal,Math.cos(a)*hub*0.55,Math.sin(a)*hub*0.55,side*w*0.47,
                hub*0.57,hub*0.13,w*0.04).rotation.z=a;
            }
          }
        }
        // The outer cover travels with the strut. Only the inboard door
        // hangs down, leaving a clear path for the wheels swinging inward.
        const doors=[];
        const offset=sign*(gap+w/2);
        const cover=!nose && part(hinge,box,skin,0,-length*0.34,offset,r*0.93,length*0.62,0.05);
        let well,seat;
        if(!exposed){
          const half=nose?gap+w*0.68:r*1.06;
          const bayX=nose?x+length/2:x, station=spec.origin-bayX;
          seat=belly(station,bayZ);
          well=node(parts,bayX,seat,sign*bayZ);
          if(nose) well.rotation.z=Math.atan2(belly(leg.s-length,0)-belly(leg.s,0),length);
          else well.rotation.x=-sign*Math.atan2(belly(station,bayZ+half)-belly(station,bayZ-half),2*half);
          part(well,box,shadow,0,-0.016,0,span,0.045,half*2);
          for(const side of nose?[-1,1]:[-sign]){
            const door=node(well,0,-0.047,side*half);
            const panel=nose?half:half*2;
            part(door,box,skin,0,0,-side*panel*0.5,span,0.045,panel*0.995);
            doors.push({door,side});
          }
        }
        legs.push({nose,hinge,lower,truck,wheels,doors,links,rad,length,r,sign,top,angle:0,
          well,seat,cover,offset,stowed,z,inset:sign*(leg.z-length-bayZ)});
      }
    }
    const rendered=[];
    if(software){
      root.add(parts);
      for(const [geo,list] of batches) for(const {o,color} of list){
        if(!materials.has(color)) materials.set(color,new T.MeshStandardMaterial({color}));
        o.add(new T.Mesh(geo,materials.get(color)));
      }
    }else{
      const mat=new T.MeshStandardMaterial({roughness:0.63,metalness:0.18});
      for(const [geo,list] of batches){
        const mesh=new T.InstancedMesh(geo,mat,list.length);
        mesh.castShadow=mesh.receiveShadow=true;
        mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
        list.forEach(({color},i)=>mesh.setColorAt(i,new T.Color(color)));
        mesh.boundingSphere=new T.Sphere(new T.Vector3(),spec.length);
        root.add(mesh);rendered.push({mesh,list});
      }
    }
    jet.setGear(false);
    let previous;
    function update(progress,travel=0,steer=0,stroke=0,pitch=0,noseContact=true){
      if(!travel && previous && previous.progress===progress && previous.stroke===stroke &&
        previous.steer===steer && previous.pitch===pitch) return;
      // The closed belly is already part of the airframe. Cull the whole
      // assembly, including instanced tyres and their shadows, once stowed.
      root.visible=progress>0;
      if(!root.visible && previous?.progress===0) return;
      wheelFaces(T,jet,progress,software);
      previous={progress,stroke,steer,pitch};
      for(const l of legs){
        const {down,door}=motion(progress,l.nose);
        const folded=1-down;
        if(l.nose) l.hinge.rotation.z=folded*halfPi;
        else l.hinge.rotation.x=l.sign*folded*halfPi;
        // Set the folded wheel within the belly fairing and leave clearance
        // between the two bogies. The oleo shortens as weight comes on.
        l.hinge.position.y=l.top+folded*(l.stowed-l.top);
        l.hinge.position.z=l.z-folded*l.inset;
        if(l.cover) l.cover.position.z=l.offset*(0.18+0.82*ease(down/0.4));
        l.lower.position.y=-l.length+stroke*down;
        const upper=-l.length*0.56, bottomPin=l.lower.position.y+l.rad*1.15;
        const dy=(upper-bottomPin)*0.5, linkLength=l.length*0.255;
        const dx=Math.sqrt(Math.max(0,linkLength*linkLength-dy*dy));
        l.links.forEach((link,i)=>{
          link.position.set(-l.rad-dx/2,upper-(i+0.5)*dy,0);
          link.scale.y=linkLength;
          link.rotation.z=(i?1:-1)*Math.atan2(dx,dy);
        });
        l.lower.rotation.y=l.nose?steer*down:0;
        l.truck.rotation.z=-pitch*down;
        if(!l.nose || noseContact) l.angle=(l.angle-travel/l.r)%(2*Math.PI);
        for(const wheel of l.wheels) wheel.rotation.z=l.angle;
        const open=l.nose?Math.max(door,down):door;
        if(l.well) l.well.position.y=l.seat+0.1*(1-open);
        for(const d of l.doors){
          d.door.rotation.x=-d.side*open*1.49;
        }
      }
      if(rendered.length){
        parts.updateMatrixWorld(true);
        for(const {mesh,list} of rendered){
          for(let i=0;i<list.length;i++) mesh.setMatrixAt(i,list[i].o.matrixWorld);
          mesh.instanceMatrix.needsUpdate=true;
          mesh.boundingBox=null;
        }
      }
    }
    return {root,legs,update};
  }
  Aircraft.gearRig=gearRig;
  Aircraft.wheelFaces=wheelFaces;
  Aircraft.taxiSteer=taxiSteer;
})();

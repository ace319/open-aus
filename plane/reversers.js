// Visual estimates for the engines represented in this fleet. The flight
// board and ADS-B reports do not include actual reverser settings.
(() => {
  const ease = x => { x = Math.min(1, Math.max(0, x)); return x*x*(3-2*x); };
  function mechanism(spec, reportedType) {
    if (!spec.engines?.length) return null;
    if (spec.family === 'bizjet') return 'target';
    // The live A320neo and 757 use the classic Airbus model as a stand-in.
    if (spec.family === 'A320' && spec.name !== 'Airbus A321neo' &&
        !['A20N','A21N','B752','B753'].includes(reportedType)) return 'pivot';
    return ['737','767','777','787','A350','A220','A320','CRJ','E-Jet'].includes(spec.family) ? 'cascade' : null;
  }

  function deployment(pose, seconds) {
    if (pose?.height !== 0 || !/^Landing roll\b/.test(pose.phase) || !(seconds > 0) || !(pose.speed > 23)) return 0;
    return ease((seconds-0.35)/1.8) * ease((pose.speed-23)/10);
  }

  function build(T, plane, kind) {
    const root = new T.Group(), moves = [];
    root.name = 'Thrust reversers';
    const {spec} = plane;
    const paint = typeof plane.livery === 'object' ? plane.livery :
      spec.liveries[plane.special || plane.livery] || spec.liveries[plane.livery];
    const finish = (color, metalness=0.1) => new T.MeshStandardMaterial({
      color, roughness:0.42, metalness, side:T.DoubleSide
    });
    const shell = finish(paint?.cowl || '#f8f9fc'), liner = finish('#252a31',0.35);
    const trim = paint?.cowlBand ? finish(paint.cowlBand) : null;
    const part = (parent,x=0,y=0,z=0) => {
      const g = new T.Group();
      g.position.set(x,y,z); parent.add(g); return g;
    };
    const tau = 2*Math.PI;
    for (const e of spec.engines) for (const side of e.mirror === false ? [1] : [1,-1]) {
      const engine = part(root,spec.origin-e.s,e.y,side*e.z);
      const ka = (e.len || 3.25)/3.25, kr = (e.d || 2.14)/2.14;
      // Same axial and radial coordinates as the stowed engine in aircraft.js.
      // A partial arc is centred on +Y so each door can rotate about its own hinge.
      function skin(parent, profile, material, span=tau, hingeX=0, hingeY=0) {
        const pts = profile.map(([x,r]) => new T.Vector2(r*kr, x*ka-hingeX));
        const geo = new T.LatheGeometry(pts,Math.ceil(48*span/tau),-Math.PI/2-span/2,span);
        geo.rotateZ(-Math.PI/2);
        if (e.flat) {
          const p = geo.attributes.position;
          for (let i=0;i<p.count;i++) {
            if (p.getY(i)<0) p.setY(i,p.getY(i)*e.flat);
            p.setZ(i,p.getZ(i)*(1+(1-e.flat)*0.22));
          }
          geo.computeVertexNormals();
        }
        geo.translate(0,-hingeY,0);
        const mesh = new T.Mesh(geo,material);
        mesh.castShadow = mesh.receiveShadow = true;
        parent.add(mesh);
        return mesh;
      }
      if (kind === 'target') {
        // G550: target doors travel aft on links and close behind a fixed nozzle.
        const x = -1.2*ka-0.49, y = kr*0.84;
        skin(engine,[[-1.2-1.16/ka,0.596],[-1.2-0.8/ka,0.7],[-1.2,0.86]],liner);
        skin(engine,[[-1.2-1.17/ka,0.6],[-1.2-1.09/ka,0.62]],finish('#939ca1',0.65));
        for (const angle of [0,Math.PI]) {
          const axis=part(engine); axis.rotation.x=angle;
          const door=part(axis,x,y);
          skin(door,[[-1.2-1.2/ka,0.614],[-1.2-0.8/ka,0.781],[-1.2-0.35/ka,0.893],[-1.2,0.93]],shell,Math.PI,x,y);
          skin(door,[[-1.2-1.2/ka,0.614],[-1.2-0.8/ka,0.745],[-1.2,0.90]],liner,Math.PI,x,y);
          const link = new T.Mesh(new T.BoxGeometry(1,0.08,0.07),liner);
          axis.add(link);
          moves.push(f => {
            door.position.x=x-1.13*f;
            door.rotation.z=f*1.04;
            link.scale.x=0.42+1.13*f;
            link.position.set(-1.2*ka-link.scale.x/2,0,0.87*kr);
          });
        }
        continue;
      }

      const forward = [[0.82,1.074],[1.18,1.052],[1.5,1.01],[1.74,0.965],[1.9,0.92]];
      const aft = [[-1.2,0.93],[-0.95,0.976],[-0.7,1.01]];
      const rim = (parent) => {
        skin(parent,[[-1.2,0.93],[-1.16,0.88],[-0.9,0.86]],liner);
        if (trim) skin(parent,[[-1.205,0.936],[-0.95,0.985],[-0.76,1.012]],trim);
      };
      if (kind === 'pivot') {
        // Four CFM56-5B panels. Keep the inlet, aft ring and fixed beams
        // in place as the forward edge lifts out into the bypass stream.
        skin(engine,forward,shell);
        skin(engine,aft,shell);
        rim(engine);
        skin(engine,[[-0.7,0.96],[0.82,1.01]],liner);
        const profile = [[-0.7,1.01],[-0.3,1.052],[0.1,1.07],[0.82,1.074]];
        for (let j=0;j<4;j++) {
          const beam=part(engine), axis=part(engine);
          beam.rotation.x=j*tau/4;
          axis.rotation.x=beam.rotation.x+tau/8;
          skin(beam,profile,shell,0.19);
          const x=-0.12*ka, y=0.91*kr, door=part(axis,x,y);
          skin(door,profile,shell,tau/4-0.19,x,y);
          skin(door,[[-0.69,0.975],[0.78,1.03],[0.82,1.074]],liner,tau/4-0.19,x,y);
          moves.push(f => { door.rotation.z=f*0.74; });
        }
      } else {
        // Translating sleeve, recessed cascade vanes and fixed fan cowl.
        const sleeve=part(engine);
        skin(engine,[[0.42,1.079],...forward],shell);
        skin(sleeve,[...aft,[-0.3,1.052],[0.12,1.07],[0.42,1.079],[0.42,1.034]],shell);
        rim(sleeve);
        const grille = finish('#ffffff',0.32);
        const canvas=document.createElement('canvas');
        canvas.width=1024; canvas.height=128;
        const g=canvas.getContext('2d');
        g.fillStyle='#15191e'; g.fillRect(0,0,1024,128);
        for (let i=0;i<128;i+=16) {
          g.fillStyle='#454d57'; g.fillRect(0,i,1024,6);
          g.fillStyle='#969ea6'; g.fillRect(0,i,1024,2);
        }
        g.fillStyle='#737b84';
        for(let i=0;i<1024;i+=32) g.fillRect(i,0,i%128 ? 3 : 8,128);
        grille.map=new T.CanvasTexture(canvas);
        grille.map.colorSpace=T.SRGBColorSpace;
        skin(engine,[[-0.47,1.005],[0.42,1.035]],grille);
        moves.push(f => { sleeve.position.x=-0.86*ka*f; });
      }
    }
    plane.group.add(root);
    root.visible=false;
    return {root,kind,update(f) {
      if (root.visible !== (f>0)) {
        root.visible=f>0;
        plane.setCowl(!root.visible);
      }
      for (const move of moves) move(f);
    }};
  }

  function update(T, plane, amount) {
    if (!plane.setCowl || (!amount && !plane.reverseRig)) return;
    if (!plane.reverseRig) {
      const kind = mechanism(plane.spec,plane.flight?.row?.type);
      if (!kind) return;
      plane.reverseRig=build(T,plane,kind);
    }
    if (plane.reverse === amount) return;
    plane.reverse=amount;
    plane.reverseRig.update(amount);
  }
  window.Aircraft.reversers={mechanism,deployment,update};
})();

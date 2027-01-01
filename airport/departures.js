// Gate movements are simulated. Distances are metres and all times use the
// playback clock, including the approach to the shared runway route.
(() => {
  const AUS = window.AUS;
  const clamp = x => Math.max(0,Math.min(1,x));
  const smooth = x => clamp(x)**2*(3-2*clamp(x));
  const mix = (a,b,t) => a.map((n,i)=>n+(b[i]-n)*t);
  const sub = (a,b) => [a[0]-b[0],a[1]-b[1]];
  const cross = (a,b) => a[0]*b[1]-a[1]*b[0];

  function path(points) {
    const stations = [0], pts = [points[0]];
    for (const p of points.slice(1)) {
      const d = AUS.util.dist(pts.at(-1),p);
      if (d > 0.001) { stations.push(stations.at(-1)+d); pts.push(p); }
    }
    const length = stations.at(-1);
    function at(s) {
      let a=0,b=pts.length-1;
      while (b-a>1) {
        const k = (a+b)>>1;
        if (s < stations[k]) b=k; else a=k;
      }
      return mix(pts[a],pts[b],(s-stations[a])/(stations[b]-stations[a]));
    }
    return {at,length,pts,stations};
  }

  // Select a path around the appropriate end of the concourse. Both paths
  // merge into G1, then use the existing hold, lineup, rotation and climb.
  function lane(gate,field,wide) {
    const t = i => field.taxiways[i].p;
    const east = [2,3,4,5,6,7,8,9,10,11].includes(+gate);
    const g1 = t(11).slice(15,east?23:30).reverse();
    // Wide wings need the parallel inner lane past the light masts on the east apron.
    const eastSide=wide ? [t(127).at(-1),...t(128).slice().reverse(),t(127)[0]] : t(127).slice().reverse();
    const north=t(131).slice().reverse();
    // At the closed end of the lane, stay on the apron side of the diagonal
    // Service Avenue wall. Blend back to the painted line before Gate 7.
    if(gate==='11' || gate==='9') north.splice(0,2,[-152,-155],[-99,-155],[-72,-163]);
    return path(east ? [
      ...north, ...eastSide,
      ...t(129).slice().reverse(), ...t(122).slice().reverse(), ...g1
    ] : [
      ...t(120).slice(2).reverse(), ...t(124).slice().reverse(),
      ...t(5).slice(15,60), ...g1
    ]);
  }
  // Pushbacks that end further along: meters past the stand line, where the turn starts, how long it straightens.
  const FINISH={3:[3,0.63,23],9:[-8,0.64,17],11:[13,0.78],25:[-12,0.7,32],27:[-18,0.6,14],29:[4,0.6,20]};
  // Gates 25 and 27 open onto the lane beside the west blast screen, one wing's length away. Aircraft keep to the
  // apron side of the lane there and ease back onto the line once they are past the screen.
  const abreast=(p,[x,z]) => (p.gate==='25' || p.gate==='27') && Math.abs(z+135)<6 ? [x,z+6*smooth((x+835)/50)] : [x,z];
  // Where the line into a stand bends, and the way back out from there. Most stands have a straight line.
  function knee(p) {
    if (!p.bend) return null;
    const {at,out}=p.bend, d=AUS.util.dist(at,out);
    return {at,back:sub(out,at).map(n=>n/d),straight:AUS.util.dist(at,[p.pos[0],p.pos[2]])};
  }
  function departureRoute(p,runway,wait=0,field=AUS.field) {
    const big=p.span>48, road=lane(p.gate,field,big);
    const start=[p.pos[0],p.pos[2]], bent=knee(p), leave=bent?.at || start, back=bent?.back || p.dir.map(n=>-n);
    let turn;
    for (let i=1;i<road.pts.length;i++) {
      const a=road.pts[i-1], b=road.pts[i], v=sub(b,a), w=sub(a,leave);
      const den=cross(back,v);
      if (Math.abs(den)<1e-8) continue;
      const d=cross(w,v)/den, u=cross(w,back)/den;
      // Lead-ins often meet exactly at a shared vertex. Roundoff after
      // aligning a door to its bridge can put u just outside both segments.
      if (u < -1e-9 || u > 1+1e-9 || d<15 || (turn && d>=turn.d)) continue;
      turn={ d, s:road.stations[i-1]+clamp(u)*AUS.util.dist(a,b) };
    }
    if (!turn) return null;
    // Roll straight back beyond adjacent wings before the tug steers the
    // nose into the onward direction. End the turn tangent to the taxiway.
    const bend = Math.min(turn.d*0.48,big?43:28);
    // The A350 requires a wider arc at the northeast corner of R1.
    // The west gates finish further along, so the tail stays clear of the west fence and the screen.
    const [past,begin,reach] = FINISH[p.gate] || [-bend,bend/turn.d];
    const stop = turn.s + past;
    const {track,drive,wrap}=AUS.steer;
    // The way out as the aircraft drives it: rounded bends, and past the join so it merges on the same curve.
    // A stand can open onto the very start of its lane, so the line runs on straight behind it.
    const lead=60, line=track([road.at(-lead),...road.pts].map(q=>abreast(p,q)).concat(runway.after||[]),{radius:big?40:30,ease:9});
    const from=line.station(lead+stop), rest=line.pose(from), ahead=[Math.cos(rest.yaw),-Math.sin(rest.yaw)];
    const a=road.at(turn.s), b=mix(a,leave,begin), c=[rest.x,rest.z];
    // Guide the main gear along the curve. The fuselage and nose swing around
    // that axle, while the stand and taxi handoff still refer to the model origin.
    const main=p.spec.gear.at(-1).s-p.spec.origin;
    const push=[start.map((n,i)=>n-main*p.dir[i])];
    if (bent) {
      // Keep the first third straight so smoothing does not pull the main wheels sideways at Gate 32.
      const reach=Math.min(bent.straight-main,AUS.util.dist(leave,b))*0.65, from=leave.map((n,i)=>n+p.dir[i]*reach), to=leave.map((n,i)=>n+back[i]*reach);
      for(let k=0;k<=12;k++) push.push(mix(mix(from,leave,k/12),mix(leave,to,k/12),k/12));
    }
    push.push(b);
    if(p.gate==='11') {
      // The stand points into the corner. Back diagonally past the parked
      // tails first, then turn in the open apron and finish pointing east.
      push.push([-131,-135],[-116,-142],[-112,-145],[-111,-149],[-112,-153],[-116,-155],[-119,-155]);
    } else {
      // The turn ends a few meters early, so the push finishes straight along the lane.
      const settle=ahead.map((n,i)=>c[i]+n*7), handle=AUS.util.dist(b,settle)*0.5;
      const inControl=mix(b,a,handle/AUS.util.dist(b,a));
      const outControl=ahead.map((n,i)=>settle[i]+n*(reach??handle));
      for(let k=1;k<=28;k++) {
        const t=k/28;
        const mid=mix(inControl,outControl,t);
        push.push(mix(mix(mix(b,inControl,t),mid,t),mix(mid,mix(outControl,settle,t),t),t));
      }
    }
    push.push(c.map((n,i)=>n-main*ahead[i]));
    const reverse=track(push,{ease:p.gate==='11'?3:4});
    const pushed=drive(reverse,{from:0,to:reverse.length,cruise:big?2.6:3,turn:0.1,accel:0.35,brake:0.35});
    const ready=p.bridge?6:3, clear=ready+wait, release=clear+pushed.duration;
    const unhook=release+4, taxi=release+13;
    const merge=runway.sample(runway.join);
    const out=drive(line,{from,to:line.station(lead+road.length),v1:merge.speed,cruise:10.5,accel:0.5});
    const join=taxi+out.duration;
    const takeoff=join+runway.events.takeoff-runway.join;
    const duration=join+runway.duration-runway.join;
    const events={clear,release,taxi,join,takeoff};
    if(runway.north) {
      events.hold=join+runway.events.hold-runway.join;
      events.liftoff=join+runway.events.liftoff-runway.join;
    }
    const end=line.pose(line.station(lead+road.length));
    function pushPose(s) {
      const pose=reverse.pose(s);
      let yaw=pose.yaw+Math.PI;
      yaw+=wrap(p.rotY-yaw)*(1-smooth(s/6))+wrap(rest.yaw-yaw)*smooth(1-(reverse.length-s)/6);
      return {x:pose.x+main*Math.cos(yaw),z:pose.z-main*Math.sin(yaw),yaw};
    }
    // Only moving tugs need the articulated path. Route reservations also
    // sample the aircraft, often long before an actual departure.
    let steering;
    function tow(t) {
      steering ||= towPath(pushPose,reverse.length,p.spec.origin-p.spec.gear[0].s);
      return steering(pushed.at(t-clear).s);
    }
    function sample(t) {
      if(t>=join) {
        const pose=runway.sample(Math.min(runway.duration-0.001,runway.join+t-join));
        return {...pose,t,bridge:1,engine:1,tug:false};
      }
      let phase, speed=0, pos=start, yaw=p.rotY;
      if (t<ready) phase=p.bridge?'Retracting jet bridge':'Connecting tug';
      else if (t<clear) phase='Awaiting pushback';
      else if (t<taxi) {
        const {s,v}=pushed.at(t-clear), pose=pushPose(s);
        speed=v; pos=[pose.x,pose.z]; yaw=pose.yaw;
        phase=t<release?'Pushback':t<release+3?'Starting engines':'Tug disconnect';
      } else {
        const {s,v}=out.at(t-taxi), pose=line.pose(s), k=smooth(1-(join-t)/6);
        speed=v; pos=[pose.x+(merge.x-end.x)*k,pose.z+(merge.z-end.z)*k];
        yaw=pose.yaw+wrap(merge.yaw-end.yaw)*k;
        phase='Taxiing to '+(runway.departure||'18L');
      }
      return {t,x:pos[0],z:pos[1],yaw,height:0,pitch:0,gear:true,speed,phase,
        bridge:smooth(t/ready), engine:smooth((t-release)/6),
        tug:t<unhook};
    }
    return {sample,tow,events,duration, crossing:a, home:tugHome(p,c,ahead,a,unhook,bent)};
  }

  const HITCH=3.9, REAR=4.96, FRONT=8.35, TUG=6.6, RADIUS=0.45;
  const offset=(p,d,yaw)=>({x:p.x+d*Math.cos(yaw),z:p.z-d*Math.sin(yaw)});
  const limit=(a,max)=>Math.min(max,Math.max(-max,a));

  // In reverse, the nose wheel leads the towbar, then the hitch leads the
  // tractor's front axle. Project both links back to their fixed lengths at
  // short intervals. Sampling by distance makes this independent of FPS and seeks.
  function towPath(plane,length,eye) {
    const {wrap}=AUS.steer, count=Math.ceil(length/0.25), step=length/count;
    const angles=[], noseAt=q=>offset(q,eye,q.yaw);
    const bearing=(a,b)=>Math.atan2(a.z-b.z,b.x-a.x);
    let hitch,front;
    for(let i=0;i<=count;i++) {
      const s=i*step, q=plane(s), nose=noseAt(q);
      const bar=hitch ? limit(wrap(bearing(nose,hitch)-q.yaw),1.12) : 0;
      hitch=offset(nose,HITCH,q.yaw+bar);
      const turn=front ? limit(wrap(bearing(hitch,front)-q.yaw-bar),0.4) : 0;
      const tractor=limit(bar+turn,1.22);
      front=offset(hitch,FRONT-HITCH,q.yaw+tractor);
      // Ease out of the turn on the straight before disconnecting.
      const k=smooth((length-s)/10);
      angles.push({bar:bar*k,tractor:tractor*k});
    }
    // Both axles steer. Aim each along its own track, including the last
    // few metres when the driver is unwinding the hitch angle.
    const axles=angles.map(({bar,tractor},i)=>{
      const q=plane(i*step), yaw=q.yaw+tractor;
      const h=offset(noseAt(q),HITCH,q.yaw+bar);
      return {yaw,rear:offset(h,REAR-HITCH,yaw),front:offset(h,FRONT-HITCH,yaw)};
    });
    let distance=0;
    for(let i=0;i<=count;i++) {
      const a=axles[Math.max(0,i-4)], b=axles[Math.min(count,i+4)], here=axles[i];
      for(const key of ['rear','front']) {
        const steer=wrap(bearing(b[key],a[key])-here.yaw);
        angles[i][key]=limit(steer,0.68)*smooth((count-i)*step/2);
        if(i) distance+=Math.hypot(here[key].x-axles[i-1][key].x,here[key].z-axles[i-1][key].z)/2;
      }
      angles[i].distance=distance;
    }
    return s=>{
      const i=Math.min(count-1,Math.floor(s/step)), a=angles[i], b=angles[i+1];
      const f=s/step-i, lerp=key=>a[key]+(b[key]-a[key])*f;
      const q=plane(s),bar=lerp('bar'),tractor=lerp('tractor');
      return {...noseAt(q),barYaw:q.yaw+bar,yaw:q.yaw+tractor,
        front:lerp('front'),rear:lerp('rear'),roll:(lerp('distance')-distance)/RADIUS};
    };
  }

  // Unhooked, the tug pulls ahead of the nose, turns onto the stand line and drives back to where it started: in
  // front of the empty stand, facing the terminal. Its own origin is the towbar's eye; it steers about its middle.
  function tugHome(p,c,ahead,crossing,start,bent) {
    const eye=p.spec.origin-p.spec.gear[0].s, reach=eye+TUG, to=p.dir;
    const from=[c[0]+ahead[0]*reach,c[1]+ahead[1]*reach], home=[p.pos[0]+to[0]*reach,p.pos[2]+to[1]*reach];
    // A tug that ends up past the stand line cuts back to it further in, clear of the wing.
    const past=(from[0]-crossing[0])*ahead[0]+(from[1]-crossing[1])*ahead[1];
    const enter=past>-4 ? 26+past*0.6 : 14;
    const line=AUS.steer.track([from,ahead.map((n,i)=>from[i]+n*5),...(bent ? [bent.back.map((n,i)=>crossing[i]-n*enter),bent.at] : [to.map((n,i)=>crossing[i]+n*enter)]),home],{radius:9,ease:3});
    const plan=AUS.steer.drive(line,{from:0,to:line.length,cruise:6,turn:0.5,side:1.3,accel:0.9,brake:0.7});
    // The steering filter rounds both tangents on tight turns. Match the
    // towbar at release and the stand heading when parking.
    const align=AUS.steer.wrap(-Math.atan2(ahead[1],ahead[0])-line.pose(0).yaw);
    const park=AUS.steer.wrap(p.rotY-line.pose(line.length).yaw);
    return {start,end:start+plan.duration,sample(t) {
      const {s,v}=plan.at(t-start), pose=line.pose(s);
      const yaw=pose.yaw+align*(1-smooth(s/6))+park*smooth(1-(line.length-s)/8);
      const bend=AUS.steer.wrap(line.pose(s+1).yaw-line.pose(s-1).yaw)/2;
      const steer=Math.atan((FRONT-REAR)*0.5*bend)*smooth(s/3)*smooth((line.length-s)/3);
      return {...offset(pose,-TUG,yaw),yaw,speed:v,front:steer,rear:-steer,roll:-s/RADIUS};
    }};
  }

  // The root is the eye on the nose gear. The tractor pivots at the hitch.
  function tug(THREE) {
    const cube = new THREE.BoxGeometry().toNonIndexed(), tire = new THREE.CylinderGeometry(RADIUS,RADIUS,0.36,16).toNonIndexed();
    const position=[], normal=[], tint=[], color3=new THREE.Color(), at=new THREE.Object3D();
    function part(color,x,y,z,l,h,w,geometry=cube) {
      at.scale.set(l,h,w); at.position.set(x,y,z); at.rotation.set(geometry===tire?Math.PI/2:0,0,0); at.updateMatrix();
      const g=geometry.clone().applyMatrix4(at.matrix);
      position.push(...g.attributes.position.array); normal.push(...g.attributes.normal.array);
      color3.set(color); for(let i=0;i<g.attributes.position.count;i++) tint.push(color3.r,color3.g,color3.b);
    }
    const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:0.66});
    function mesh() {
      const geometry=new THREE.BufferGeometry();
      for(const [name,list] of [['position',position],['normal',normal],['color',tint]]) {
        geometry.setAttribute(name,new THREE.Float32BufferAttribute(list,3));
        list.length=0;
      }
      const m=new THREE.Mesh(geometry,material);
      m.castShadow=m.receiveShadow=true;
      return m;
    }
    const white=0xedece4, yellow=0xffb420, black=0x242832;
    part(yellow,HITCH/2,0.35,0,HITCH,0.17,0.18);
    const root=new THREE.Group().add(mesh()), tractor=new THREE.Group();
    root.add(tractor);
    tractor.position.x=HITCH;
    part(black,6.6,0.55,0,5.6,0.56,2.65);
    part(white,6.6,0.96,0,5.35,0.55,2.8);
    part(0x294152,7.85,1.59,0,1.7,0.85,2.28);
    part(white,7.85,2.06,0,1.88,0.16,2.48);
    part(yellow,7.7,2.27,0,0.32,0.28,0.32);
    for(const side of [-1,1]) {
      part(yellow,6.6,0.98,side*1.41,5.2,0.16,0.04);
      part(white,8.56,1.6,side*1.13,0.12,0.88,0.1);
    }
    const chassis=mesh();
    chassis.position.x=-HITCH;
    tractor.add(chassis);
    const wheels=[];
    for(const side of [-1,1]) {
      part(black,0,0,0,1,1,1,tire);
      part(white,0,0,side*0.19,0.5,0.15,0.5,tire);
      part(black,0.12,0,side*0.22,0.075,0.075,0.04);
      const wheel=mesh();
      for(const x of [REAR,FRONT]) {
        const m=x===REAR ? wheel : wheel.clone();
        m.position.set(x-HITCH,RADIUS,side*1.30);
        tractor.add(m);
        wheels.push({m,x});
      }
    }
    root.userData.place=({x,z,yaw,barYaw=yaw,rear=0,front=0,roll=0})=>{
      root.position.set(x,0,z);
      root.rotation.y=barYaw;
      tractor.rotation.y=yaw-barYaw;
      for(const w of wheels) w.m.rotation.set(0,w.x===REAR?rear:front,roll,'YXZ');
    };
    return root;
  }
  // Reserve a slot on the background loop before starting a demonstration.
  // The tug waits at the stand so background traffic stays continuous.
  function slot(route,traffic,clock,offsets) {
    if (!offsets.length) return 0;
    const samples=[];
    for (let t=0;t<route.events.takeoff+20;t++) samples.push(route.sample(t));
    const background = Array.from({length:Math.ceil(traffic.duration)},(_,i)=>traffic.sample(clock+i));
    for (let shift=0;shift<traffic.duration;shift++) {
      const free=offsets.every(offset=>samples.every((p,i)=>{
        const t=offset+shift+i;
        const q=background[Math.floor(t%traffic.duration)];
        return Math.abs(p.x-q.x)>68 || Math.hypot(p.x-q.x,p.z-q.z)>68;
      }));
      if (free) return shift;
    }
    return null;
  }
  function clear(path,movers) {
    return movers.every(plane=>{
      const d=plane.departure;
      if (!d) return true;
      const end=Math.min(path.events.takeoff+20,d.path.duration-d.t);
      for (let i=0;i<end;i++) {
        const a=path.sample(i), b=d.path.sample(d.t+i);
        if (Math.hypot(a.x-b.x,a.z-b.z,a.height-b.height)<65) return false;
      }
      return true;
    });
  }
  AUS.departures={abreast,knee,route:departureRoute,tug,slot,clear};
})();

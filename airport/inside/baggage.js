// A walkable interpretation of the arrivals hall. Bags are scenery, with no
// connection to a flight or a passenger. Distances along the belts are metres.
(() => {
  const inside = window.AUS.inside;
  const PI = Math.PI;
  function beltAt(b, distance) {
    const {x, z, half: h, radius: r} = b;
    const side = 2 * h, arc = PI * r, lap = 2 * (side + arc);
    const d = ((distance % lap) + lap) % lap;
    if (d < side) return [x + r, z + h - d, PI / 2];
    if (d < side + arc) {
      const a = (d - side) / r;
      return [x + r * Math.cos(a), z - h - r * Math.sin(a), PI / 2 + a];
    }
    if (d < 2 * side + arc) return [x - r, z - h + d - side - arc, 1.5 * PI];
    const a = (d - 2 * side - arc) / r;
    return [x - r * Math.cos(a), z + h + r * Math.sin(a), 1.5 * PI + a];
  }
  inside.beltAt = beltAt;
  // Distance zero is the transfer onto the ring. Each case makes one
  // full circuit, then travels to the covered return under the infeed.
  // There are 8.5 bag intervals per lap, so arrivals fill alternating slots.
  function delivery(b) {
    const lap=4*b.half+2*PI*b.radius;
    const join=b.z-b.half-b.radius, start=b.wall+1;
    const inclineEnd=b.z, slope=(3.5-.99)/(b.wall-inclineEnd);
    return {lap,join,start,inclineEnd,slope,period:2*lap};
  }
  function caseAt(b,track,d){
    const {lap,join,start,inclineEnd,slope,period}=track;
    const s=((d+lap/2)%period+period)%period-lap/2;
    if(s<0){
      const z=join-s*2*(start-join)/lap;
      const distance=z-join, slide=Math.min(1,distance/1.28);
      // Blend the pitch over the wheelbase at both changes of slope.
      const blend=v=>Math.max(0,Math.min(1,.5+v/.62));
      const turn=Math.min(1,distance/.86);
      const tilt=Math.atan(slope*blend(z-inclineEnd)+.39/1.28*blend(1.28-distance));
      return {x:b.x,y:.60+.39*slide+Math.max(0,z-inclineEnd)*slope,z,
        yaw:PI-.5*PI*turn,pitch:.42*(1-turn),roll:-tilt*turn,
        hidden:z>=b.wall+.56};
    }
    const [x,z,yaw]=beltAt(b,s+2*b.half+PI*b.radius/2);
    return {x,y:.60,z,yaw,pitch:.42,roll:0,hidden:false};
  }
  Object.assign(inside,{delivery,caseAt});


  inside.baggage = function (T, plan) {
    const {west, east, north, south, floor, columns, belts} = plan;
    const scene = new T.Scene(), room = new T.Group();
    room.position.y = floor; scene.add(room);
    scene.background = new T.Color(0xc7d6de);
    scene.fog = new T.FogExp2(0xbecbd5, 0.009);
    const key = new T.DirectionalLight(0xfff2da, 1.75);
    key.position.set(-3, 6, 3);
    scene.add(new T.HemisphereLight(0xf7fbff, 0xe5d6ca, 2.04), key);
    const width = east - west, depth = south - north, mid = (east + west) / 2, center = (north + south) / 2;
    const ceiling = 11.2, steel = 0x9eacb5, chrome = 0xd4dfe2, dark = 0x253443;
    const cube = new T.BoxGeometry(), round = new T.CylinderGeometry(1, 1, 1, 64);
    const lit = new T.MeshPhongMaterial({specular:0x353537, shininess:34});
    const glow = new T.MeshBasicMaterial({toneMapped:false});
    const tmp = new T.Object3D(), paint = new T.Color();
    const blocks = [], drums = [], strips = [], luggage = [];
    const box = (...args) => blocks.push(args);
    const drum = (x,y,z,r,h,c) => drums.push([x,y,z,r,h,r,c]);
    const light = (...args) => strips.push([...args,0xfff8de]);
    function batch(geometry, material, parts) {
      const mesh = new T.InstancedMesh(geometry, material, parts.length);
      parts.forEach(([x,y,z,w,h,d,c,yaw=0,tilt=0],i) => {
        tmp.position.set(x,y,z); tmp.rotation.set(tilt,yaw,0,"YXZ"); tmp.scale.set(w,h,d); tmp.updateMatrix();
        mesh.setMatrixAt(i,tmp.matrix); mesh.setColorAt(i,paint.set(c));
      });
      room.add(mesh);
      return mesh;
    }
    function texture(w,h,draw) {
      const canvas = document.createElement('canvas');
      canvas.width=w; canvas.height=h;
      draw(canvas.getContext('2d'),w,h);
      const tex = new T.CanvasTexture(canvas);
      tex.colorSpace=T.SRGBColorSpace; tex.anisotropy=4;
      return new T.MeshBasicMaterial({map:tex,toneMapped:false});
    }
    function panel(mat,x,y,z,w,h,yaw=0) {
      const face = new T.Mesh(new T.PlaneGeometry(w,h), mat);
      face.position.set(x,y,z); face.rotation.y=yaw;
      room.add(face);
      return face;
    }
    function label(title, number) {
      return texture(1024,256,(c,w,h) => {
        c.fillStyle='#112940'; c.fillRect(0,0,w,h);
        c.fillStyle='#ffc858'; c.fillRect(0,0,number?252:14,h);
        c.textBaseline='middle'; c.textAlign='center';
        if (number) {
          c.fillStyle='#162941'; c.font='bold 222px Arial'; c.fillText(number,126,143);
          c.fillStyle='#b7d2e2'; c.font='46px Arial'; c.fillText('RECLAMO DE EQUIPAJE',638,189);
        }
        c.fillStyle='white'; c.font='bold 86px Arial';
        c.fillText(title,number?638:w/2,number?94:136,number?708:944);
      });
    }
    // Each bay has a terrazzo tile grid, reflections of the light tracks,
    // inlaid borders and a diffuse shadow under the carousel.
    const tile = texture(1024,1434,(c,w,h) => {
      c.fillStyle='#b9b5ac'; c.fillRect(0,0,w,h);
      let seed=319;
      const random=()=> (seed=seed*16807%2147483647)/2147483647;
      for(let i=0;i<90000;i++){
        c.fillStyle=i%2?'#fffaec50':'#605b5150';
        c.fillRect(random()*w,random()*h,random()*2,1.4);
      }
      for(let x=0;x<w;x+=64) {
        c.fillStyle='#595b5a60'; c.fillRect(x,0,1,h);
        for(let y=0;y<h;y+=64) c.fillRect(x,y,64,1);
      }
      for(const x of [178,846]){
        const shine=c.createLinearGradient(x-126,0,x+126,0);
        for(const [t,color] of [[0,'#ffffff00'],[.5,'#fff9ed88'],[1,'#ffffff00']]) shine.addColorStop(t,color);
        c.fillStyle=shine;c.fillRect(x-126,0,252,h);
      }
      for(const y of [198,h-210]){
        c.fillStyle='#576570';c.fillRect(0,y,w,12);c.fillRect(0,y+17,w,3);
      }
      c.shadowColor='#15232eac'; c.shadowBlur=54;
      c.lineCap='round';
      for(const [r,stroke] of [[5.1,'#566577'],[5.02,'#d4b27f'],[4.94,'#a2a099'],[4.3,'#403f40']]){
        c.beginPath();c.moveTo(w/2,h/2-210);c.lineTo(w/2,h/2+210);
        c.strokeStyle=stroke;c.lineWidth=r*102.4;c.stroke();
      }
    });
    const curb = label('Ground Transportation  ↑');
    const welcome = label('Welcome to Austin');
    const customs = label('International Arrivals');
    const glass = texture(128,256,(c,w,h)=>{
      const g=c.createLinearGradient(0,0,0,h);
      for(const [stop,value] of [[0,'#476077'],[.21,'#91adbd'],[.52,'#deedf3'],[.54,'#879fa4'],[.65,'#698396'],[1,'#536170']]) g.addColorStop(stop,value);
      c.fillStyle=g; c.fillRect(0,0,w,h);
      c.fillStyle='#e1f6ff96'; c.fillRect(0,158,w,7);
    });
    // The overlook and the escalator openings share the walking plan.
    const g=plan.gallery, deck=g.height, back=g.back, lobbyDepth=back-south;
    const pane=new T.MeshPhongMaterial({color:0x9bccdf,transparent:true,opacity:.24,depthWrite:false});
    const glazing=[], steps=[];
    box(mid,ceiling+.1,center,width,.2,depth,0xddd9cb);
    box(mid,ceiling+.1,south+lobbyDepth/2,width,.2,lobbyDepth,0xdfdfda);
    for(const x of [west,east]) box(x,ceiling/2,center+lobbyDepth/2,.1,ceiling,depth+lobbyDepth,0xb7aa98);
    box(mid,deck/2,south+lobbyDepth/2,width,deck,lobbyDepth,0xb5a38f);
    box(mid,deck-.23,south,width,.46,.18,steel);

    box(mid,(ceiling+4.9)/2,north,width,ceiling-4.9,.12,0xaca89d);
    box(mid,deck-.32,north+.65,width,.64,1.4,dark);
    for(const x of [west,...g.banks]){
      const start=x===west?west:x+g.half;
      const end=(g.banks.find(k=>k>x)??(east+g.half))-g.half;
      const cx=(start+end)/2;
      glazing.push([cx,deck+.55,south,end-start,1.1,.06,0xffffff]);
      box(cx,deck+1.12,south,end-start,.075,.09,chrome);
      for(let k=start;k<end;k+=1.8) box(k,deck+.54,south,.055,1.08,.075,steel);
    }
    for(const [x,z] of columns) {
      box(x,ceiling/2,z,.82,ceiling,.82,0x474c54);
      for(let i=0;i<8;i++){
        const size=1.02-i*.035;
        box(x,i*1.34+.66,z,size,1.316,size,0x5e6368);
      }
      box(x,deck+1.55,z,.37,.18,1.6,dark);
      light(x,deck+1.44,z,.34,.04,1.54);
    }
    for(const bank of g.banks) {
      const international=bank===plan.arrivals.bank;
      const run=g.top-g.foot, slope=Math.atan2(deck,run), len=Math.hypot(deck,run);
      const z=(g.foot+g.top)/2;
      for(const dx of [-g.half,0,g.half]){
        const x=bank+dx;
        box(x,deck/2-.31,z,.23,.74,len,steel,0,-slope);
        glazing.push([x,deck/2+.52,z,.09,1.02,len,0xffffff,0,-slope]);
        for(const [y,thick,c] of [[.09,.14,steel],[.96,.12,chrome],[1.045,.08,0x24272b]]){
          box(x,deck/2+y,z,.19,thick,len,c,0,-slope);
          for(const [h,landing] of [[deck,g.top+.5],[0,g.foot-.42]]){
            box(x,h+y,landing,.19,thick,1,c);
          }
        }
        for(const [h,landing] of [[deck,g.top+.5],[0,g.foot-.42]]){
          glazing.push([x,h+.51,landing,.095,.95,.95,0xffffff]);
          box(x,h+.51,landing,.055,1,.07,steel);
        }
      }
      for(const dir of [-1,1]){
        const x=bank+dir*g.lane;
        box(x,deck/2-.41,z,1.85,.53,len,dark,0,-slope);
        for(const [h,landing] of [[deck,g.top+.54],[0,g.foot-.54]]){
          box(x,h-.025,landing,1.85,.07,1.14,steel);
          box(x,h+.014,landing,1.83,.013,.095,0xf2bd3c);
        }
        for(let i=0;i<28;i++){
          steps.push([x,0,0,1.83,.23,run/28+.002,0x48515a],[x,0,0,1.79,.012,.021,0xe9b845]);
        }
      }
      box(bank,deck+2.82,g.top-1.6,4.25,1.08,.12,dark);
      panel(label(international?'↓   Passport Control':'↓   Baggage Claim'),bank,deck+2.82,g.top-1.53,4.18,1.045);
      panel(label(international?'International Arrivals':'↑   Ticketing'),bank,deck+2.82,g.top-1.67,4.18,1.045,PI);
      for(const dx of [-1.6,1.6]) box(bank+dx,(ceiling+deck+3.3)/2,g.top-1.6,.038,ceiling-deck-3.3,.038,dark);
      box(bank,3.65,g.foot+.5,3.87,.99,.12,dark);
      panel(label(international?'International Arrivals':'↑   Ticketing'),bank,3.65,g.foot+.43,3.8,.95,PI);
      panel(international?label("←   Passport Control"):curb,bank,3.65,g.foot+.57,3.8,.95);
      for(const dx of [-1.4,1.4]) box(bank+dx,(ceiling+4.1)/2,g.foot+.5,.035,ceiling-4.1,.035,dark);
    }
    inside.arrivals(plan, {box, drum, light, glazing, panel, texture, label, glass, ceiling, steel, chrome, dark});
    const wheels=[];
    const tools={box,drum,light,glazing,panel,texture,label,steel,chrome,dark,wheels};
    inside.curbside(plan,tools);
    const screens=inside.claimDisplays(plan,tools);
    batch(new T.CylinderGeometry(1,1,1,24).rotateX(PI/2),lit,wheels);
    batch(cube,pane,glazing);
    const treads=batch(cube,lit,steps);
    treads.frustumCulled=false;
    let travel=0;
    function advanceSteps(dt){
      const pitch=(g.top-g.foot)/28;
      travel=(travel+dt*.72)%pitch;
      steps.forEach(([x,, ,w,h,d],i)=>{
        const dir=Math.sign(x-plan.bankAt(x));
        const k=(Math.floor(i/2)%28)+.5;
        const z=g.foot+((k*pitch-dir*travel+28*pitch)%(28*pitch));
        const edge=i%2;
        tmp.position.set(x,plan.rise(x,z)+(edge ? .006 : -.115),z+(edge?-.16:0));
        tmp.rotation.set(0,0,0);tmp.scale.set(w,h,d);tmp.updateMatrix();
        treads.setMatrixAt(i,tmp.matrix);
      });
      treads.instanceMatrix.needsUpdate=true;
    }

    for(const b of belts) {
      const {x,z,number} = b;
      panel(tile,x,.001,z,20,depth).rotation.x=-PI/2;
      for(const dx of [-6,4]){
        box(x+dx,ceiling-.055,z,3.2,.1,15,0x989a97);
        strips.push([x+dx,ceiling-.12,z,3,.04,14.8,0xdaf5ff]);
        for(const dz of [-5,0,5]) box(x+dx,ceiling-.17,z+dz,3,.09,.055,chrome);
      }
      for(const dz of [-12,11,17]){
        for(let j=-8;j<10;j+=4) light(x+j,ceiling-.04,z+dz,.33,.085,.32);
      }
      if (number === 8) {
        carousel(b);
        feeder(b);
        continue;
      }
      for(let k=-5;k<5;k++){
        box(x+2*k,2.5,south-.1,.032,5,.09,0x9c8d7b);
        box(x+2*k+1,deck+2.15,north+.1,1.97,1.56,.17,k%3?0xab6a36:0x615c57);
        box(x+2*k,deck+2.7,north+.1,.07,5.4,.16,chrome);
      }
      panel(number===7?customs:welcome,x+5.7,2.54,south-.22,5,1.25,PI);
      const sx=x+1.58;
      box(sx,2.54,z,.72,3.5,.72,0x474546);
      box(sx,3.57,z,1.05,1.08,1.05,0x3b3333);
      const numberFace=texture(192,192,(c,w,h)=>{
        c.fillStyle='#3b3333'; c.fillRect(0,0,w,h);
        c.textAlign='center';c.fillStyle='#fff3cb';c.font='bold 148px Arial';c.fillText(number,w/2,150);
      });
      for(let k=0;k<4;k++){
        const a=k*PI/2;
        panel(numberFace,sx+.53*Math.sin(a),3.57,z+.53*Math.cos(a),1,1,a);
      }
      carousel(b);
      feeder(b);
      guitar(x-1.62,z-3.1,number,PI+.65);
      if(number===4) guitar(x+1.54,z-3.8,8,PI+.15);
    }

    function feeder(b) {
      const {x,z,half,radius}=b, {join,inclineEnd}=delivery(b);
      // Stainless cheeks frame a rubber conveyor from the opening in the
      // wall, across the island, then down a short transfer plate.
      function run(a,h1,end,h2){
        const length=Math.hypot(end-a,h2-h1), angle=-Math.atan2(h2-h1,end-a);
        const y=(h1+h2)/2, cz=(a+end)/2;
        box(x,y-.095,cz,1.36,.18,length,0x242729,0,angle);
        for(const dir of [-1,1]){
          box(x+dir*.71,y-.055,cz,.1,.32,length,steel,0,angle);
          box(x+dir*.71,y+.108,cz,.12,.032,length,chrome,0,angle);
          box(x+dir*.638,y+.035,cz,.048,.09,length,0x30343a,0,angle);
        }
        for(let k=.25;k<length;k+=.51){
          const t=k/length;
          box(x,h1+t*(h2-h1),a+t*(end-a),1.22,.012,.023,0x505459,0,angle);
        }
      }
      run(inclineEnd,.99,south,3.5);
      run(join+1.28,.99,inclineEnd,.99);
      run(join+.56,.77,join+1.28,.99);
      // A dark recess and a valance hide the end of the belt inside the wall.
      box(x,3.95,south-.115,1.9,1.48,.17,dark);
      box(x,3.96,south-.21,1.62,1.24,.04,0x11151a);
      for(let k=-6;k<=6;k++) box(x+k*.123,4.25,south-.244,.112,.68,.032,0x242629);
      for(const dir of [-1,1]){
        box(x+dir*.92,3.95,south-.26,.095,1.47,.22,steel);
        box(x+dir*.83,1.13,z+6.9,.14,2.26,.16,steel);
      }
      box(x,4.66,south-.27,1.94,.12,.22,chrome);
      strips.push([x,4.68,south-.39,.36,.06,.034,0xffb942]);
      // Enclosed service section conceals the end of the simulated route.
      const rear=z+half+radius;
      box(x,1.5,rear,3.3,.21,2.04,steel);
      for(const dir of [-1,1]){
        box(x,1.02,rear+dir*.98,3.3,1,.12,steel);
        box(x,1.32,rear+dir*1.05,3.3,.08,.02,dark);
        for(let j=-5;j<=5;j++) box(x+dir*1.57,1.01,rear+j*.15,.055,.92,.145,0x24272b);
      }
    }

    function carousel(b) {
      const {x,z,half:h,radius:r,width:w,number} = b;
      function layer(y,height,radius,color) {
        box(x,y,z,2*radius,height,2*h,color);
        for(const dir of [-1,1]) drum(x,y,z+dir*h,radius,height,color);
      }
      const outer=r+w/2;
      layer(.14,.28,outer-.08,dark);
      layer(.28,.12,outer+.06,steel);
      layer(.335,.032,outer+.08,chrome);
      layer(.345,.026,outer,0x272c2d);
      layer(.59,.54,r-w/2,steel);
      layer(.87,.06,r-w/2,chrome);
      layer(.91,.035,r-w/2-.04,number===8?0x827b70:0x48443f);
      const track=delivery(b), {lap}=track, count=Math.ceil(lap/.21);
      for(let i=0;i<count;i++){
        const [px,pz,yaw]=beltAt(b,i*lap/count);
        box(px,.567,pz,lap/count-.008,.055,w+.08,i%4===0?0x949b9e:0xb6bab9,yaw,.42);
      }
      const colors=[0x22496b,0xbd4329,0x30343a,0x178085,0xd39845,0x653454,0x495a70,0x252631,0x828865];
      for(let i=0;i<17;i++){
        const n=i+number*7;
        luggage.push({b,track,d:track.period*(i+.17*number)/17,speed:.64+.02*(number%4),color:colors[(n*5+Math.floor(i/3))%colors.length],
          length:number===8 && i%5===0 ? .95 : .62+(n%4)*.05, angle:.25*Math.sin(n*5)});
      }
    }

    // Eight original painted sculptures inspired by the guitars at AUS.
    function guitar(x,z,number,yaw) {
      const g=new T.Group();
      g.position.set(x,.94,z); g.rotation.order='YXZ'; g.rotation.y=yaw; g.rotation.z=number%2?.15:-.15;
      room.add(g);
      box(x,1.02,z,1.4,.18,1.3,steel); box(x,1.145,z,1.3,.07,1.2,dark);
      const paint=[0x127e8b,0xd98324,0x2663ae,0xb83228,0x337865,0x673d8e,0x2679a6,0xd67437][number-1];
      const outline=new T.Shape();
      outline.moveTo(0,.22);
      outline.bezierCurveTo(.68,.22,.87,.72,.54,1.07);
      outline.bezierCurveTo(.28,1.42,.88,1.68,0,1.83);
      outline.bezierCurveTo(-.88,1.68,-.28,1.42,-.54,1.07);
      outline.bezierCurveTo(-.87,.72,-.68,.22,0,.22);
      const body=new T.Mesh(new T.ExtrudeGeometry(outline,{depth:.24,bevelThickness:.045,bevelSize:.04,bevelSegments:3}),
        new T.MeshPhongMaterial({color:paint,specular:0x706048,shininess:18}));
      g.add(body);
      function detail(geo,c,a,b,d,w,h,l) {
        const obj=new T.Mesh(geo,new T.MeshPhongMaterial({color:c}));
        obj.position.set(a,b,d);obj.scale.set(w,h,l);g.add(obj);return obj;
      }
      const bar=(...v)=>detail(cube,...v);
      bar(0x402825,0,2.24,.24,.19,1.47,.14);
      bar(0xb17745,0,3.09,.24,.27,.43,.14);
      for(let i=0;i<3;i++) bar(chrome,0,2.96+i*.13,.24,.41,.063,.09);
      for(let i=0;i<12;i++) bar(0xf0d6a2,0,1.65+i*.104,.316,.19,.013,.018);
      for(const [r,c,d] of [[.246,0xf6d495,.295],[.202,0x241f22,.306]]) {
        detail(round,c,0,1.17,d,r,.018,r).rotation.x=PI/2;
      }
      for(let j=0;j<14;j++){
        const a=j*2*PI/14;
        bar(j%2?0xffce55:0x78dace,.315*Math.cos(a),1.17+.315*Math.sin(a),.292,.035,.096,.018).rotation.z=a-PI/2;
      }
      // Sunburst on the reverse, visible from the opposite aisle.
      for(let j=0;j<12;j++){
        const a=j*PI/6;
        bar(j%2?0xf4b54d:0xf5dfaa,.33*Math.cos(a),.8+.33*Math.sin(a),-.052,.055,.24,.02).rotation.z=a-PI/2;
      }
      detail(round,0xf5dfaa,0,.8,-.05,.17,.023,.17).rotation.x=PI/2;
      bar(0x31252a,0,.69,.309,.52,.095,.046);
      for(let i=0;i<6;i++) bar(chrome,(i-2.5)*.029,1.92,.34,.008,2.49,.009);
    }
    batch(cube,lit,blocks); batch(round,lit,drums); batch(cube,glow,strips);

    // Build the cases once, then move their parts as rigid units on one
    // continuous loop. Keep the bounding volume valid through every turn.
    const parts=[];
    for(const bag of luggage){
      const l=bag.length;
      parts.push([0,.587,0,l+.025,.025,.48,0x181b20],[0,.75,0,l,.302,.46,bag.color],
        [0,.746,0,l+.01,.025,.47,dark],[l/2+.036,.75,0,.034,.034,.21,dark],
        [.11,.907,0,.065,.009,.4,0xf5eee1]);
      for(const s of [-1,1]){
        parts.push([-.5*l,.646,s*.17,.074,.096,.063,0x222529],[l/2+.02,.75,s*.1,.05,.034,.022,steel],
          [s*l*.34,.75,0,.028,.31,.47,0x242833]);
      }
    }
    // Round the corners of the shells and straps with a shared mesh.
    const shell=new T.BoxGeometry(1,1,1,3,3,3);
    const {position,normal}=shell.attributes;
    const p=new T.Vector3(), core=new T.Vector3();
    for(let i=0;i<position.count;i++){
      p.fromBufferAttribute(position,i);
      for(const axis of ['x','y','z']) if(Math.abs(p[axis])<.4) p[axis]=Math.sign(p[axis])*.4;
      core.copy(p).clampScalar(-.4,.4);
      p.sub(core).normalize();
      normal.setXYZ(i,p.x,p.y,p.z);
      p.multiplyScalar(.1).add(core);
      position.setXYZ(i,p.x,p.y,p.z);
    }
    for(const p of parts) p[1]-=.578;
    const cases=batch(shell,lit,parts), local=cases.instanceMatrix.array.slice();
    cases.frustumCulled=false;
    cases.instanceMatrix.setUsage(T.DynamicDrawUsage);
    const matrix=new T.Matrix4(), perBag=parts.length/luggage.length;
    function update(dt) {
      advanceSteps(dt);
      let i=0;
      for(const bag of luggage){
        bag.d=(bag.d+dt*bag.speed)%bag.track.period;
        const {x,y,z,yaw,pitch,roll,hidden}=caseAt(bag.b,bag.track,bag.d);
        tmp.position.set(x,y,z);tmp.scale.setScalar(hidden?0:1);
        tmp.rotation.set(pitch,yaw+bag.angle,roll,'YXZ');tmp.updateMatrix();
        for(let j=0;j<perBag;j++){
          matrix.fromArray(local,16*i).premultiply(tmp.matrix);cases.setMatrixAt(i++,matrix);
        }
      }
      cases.instanceMatrix.needsUpdate=true;
    }
    update(0);
    return {scene,plan,update,screens};
  };
})();

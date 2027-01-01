// Southeast Austin beyond the airport survey. The overhead map and the
// close meshes use a single set of projected OpenStreetMap footprints.
(() => {
  'use strict';
  const A=window.AUS, up=[0,1,0], rad=Math.PI/180;
  const points=(row,n)=>{
    const p=[];
    for(let i=n;i<row.length;i+=2)p.push([row[i],row[i+1]]);
    return p;
  };
  const smooth=t=>t<=0?0:t>=1?1:t*t*(3-2*t);
  const near=([x,z])=>Math.abs(x)<3000 && z> -3000 && z<5250;
  const edgeRoad=r=>r===A.field.roads[192]||r===A.field.roads[560]||r===A.field.roads[1522];
  // Interpolate the very same two triangles used for each 250 m terrain
  // cell. A second sample of the noise function would leave cars floating.
  function terrain(height){
    const cache=new Map();
    function corner(x,z){
      const key=x*100000+z;
      if(!cache.has(key)) cache.set(key,height(x,z));
      return cache.get(key);
    }
    return (x,z)=>{
      const a=Math.floor(x/250)*250,b=Math.floor(z/250)*250;
      const s=(x-a)/250,t=(z-b)/250;
      return s+t<1 ? corner(a,b)*(1-s-t)+corner(a+250,b)*s+corner(a,b+250)*t :
        corner(a+250,b+250)*(s+t-1)+corner(a+250,b)*(1-t)+corner(a,b+250)*(1-s);
    };
  }

  function highwayPlan(kit,height) {
    const joins=new Map(), segments=[], fixed=new Set();
    // The field export and regional export round the same coordinates
    // to different precisions. Reuse the original lane endpoints.
    const ends=[192,560,1522,1504,207,558,199,1246,1071,1072,449,460,484,648]
      .flatMap(i=>[A.field.roads[i].p[0],A.field.roads[i].p.at(-1)]);
    function junction(p){
      const key=p.join();
      if(!joins.has(key)){
        const anchor=ends.find(q=>kit.dist(p,q)<1.7);
        const j={p:anchor||p,h:0};
        if(anchor) fixed.add(j);
        joins.set(key,j);
      }
      return joins.get(key);
    }
    for(const row of A.regionData.highways){
      const [route,lanes,layer,link]=row;
      const line=points(row,4),a=junction(line[0]),b=junction(line.at(-1));
      line[0]=a.p;line[line.length-1]=b.p;
      const len=kit.length(line);
      if(len<1)continue;
      const lift=Math.max(0,layer)*8.4;
      a.h=Math.max(a.h,lift);b.h=Math.max(b.h,lift);
      segments.push({route,lanes,layer,link,line,len,a,b,lift});
    }
    // Share bridge elevations across changes in lane count and extend
    // approaches along adjacent ways with a limited gradient.
    // Bound each ramp by its distance to a fixed airport connection
    // before raising adjacent approaches. Both ends share one elevation.
    const grade=.045;
    for(const j of joins.values())j.limit=fixed.has(j)?0:Infinity;
    function propagate(adjust){
      for(let pass=0;pass<joins.size;pass++){
        let changed=false;
        for(const {a,b,len} of segments){
          changed=adjust(a,b,grade*len)||changed;
          changed=adjust(b,a,grade*len)||changed;
        }
        if(!changed)break;
      }
    }
    propagate((a,b,d)=>{
      if(a.limit<=b.limit+d)return false;
      a.limit=b.limit+d;
      return true;
    });
    for(const j of joins.values())j.h=Math.min(j.limit,j.h);
    propagate((a,b,d)=>{
      if(a.h>=b.h-d)return false;
      a.h=b.h-d;
      return true;
    });
    const streets=[];
    for(const r of segments){
      const {a,b,len,line,lanes,route,link}=r;
      const pts=kit.resample(line,16);
      pts[0]=a.p;pts[pts.length-1]=b.p;
      const hv=pts.map(([x,z],i)=>{
        const d=i*len/(pts.length-1);
        const lift=r.lift ? a.h+(b.h-a.h)*smooth(d/len) :
          Math.max(0,a.h-grade*d,b.h-grade*(len-d));
        const edge=Math.min(a.limit/grade+d,b.limit/grade+len-d);
        return height(x,z)+lift+.022+.18*smooth(edge/55);
      });
      r.pts=pts;r.hv=hv;r.half=lanes*1.8+(link?.65:1.55);
      // Use the same traffic engine and the airport-wide vehicle budget.
      // Preserve one through lane across changes in the number of lanes.
      for(let i=0;i<lanes;i++){
        const off=(i-(lanes-1)/2)*3.6;
        streets.push({pts,hv,off:i,offsets:pts.map(()=>off),base:'regional'+route+'-'+link,
          cnt:Math.round(len*(link?6:10)/1000/lanes),v:link?18:route===130?33:27});
      }
    }
    return {segments,streets};
  }

  function renderHighways(plan,mesh,C,height){
    const road=C('#54565a'),edge=C('#b3ad9d'),yellow=C('#e4b653'),white=C('#deddd3');
    const wall=C('#878781'),dark=C('#474844');
    for(const roadSegment of plan.segments){
      const {pts,hv,half,lanes}=roadSegment;
      const normals=A.util.offset(pts,1);
      function at(i,d,h=0) {
        const [x,z]=pts[i], [a,b]=normals[i];
        return [x+(a-x)*d,hv[i]+h,z+(b-z)*d];
      }
      for(let i=1;i<pts.length;i++){
        const band=(a,b,y,c)=>mesh.quad(at(i-1,a,y),at(i,a,y),at(i,b,y),at(i-1,b,y),c,c,up);
        band(-half,half,0,road);
        for(const s of [-1,1]){
          const d=half*s;
          band(d,d-s*.48,.015,edge);
          band(d-s*.91,d-s*1.1,.026,s>0?yellow:white);
          const p=at(i,d),q=at(i,0);
          mesh.quad(at(i-1,d),p,at(i,d,-1.05),at(i-1,d,-1.05),wall,dark,[p[0]-q[0],0,p[2]-q[2]]);
        }
        if(i%2)for(let j=1;j<lanes;j++){
          const d=(j-lanes/2)*3.6;
          band(d-.085,d+.085,.026,white);
        }
        const [x,z]=pts[i],y=height(x,z);
        if(i%4===2 && hv[i]-y>3.5){
          const overRoad=plan.segments.some(r=>r!==roadSegment &&
            r.pts.some((p,k)=>k && r.hv[k]<hv[i] && A.util.segDist([x,z],r.pts[k-1],p)<r.half+1.5));
          if(!overRoad)mesh.box(x,y-.25,z,1.7,1.7,hv[i]-y,0,wall);
        }
      }
    }
  }

  const landColor={parking:'#666868',wood:'#3c5839',forest:'#415c39',wetland:'#455f47',scrub:'#626e47',
    park:'#536d42',golf_course:'#788b50',grass:'#81854c',meadow:'#898653',
    pitch:'#79884f',school:'#989281',industrial:'#8a8880',residential:'#677357',
    construction:'#be9c72',quarry:'#b69a76',farmland:'#a19562',water:'#2c5056'};
  const roofs=['#876e5c','#5e6465','#b3aa96','#747475','#825447','#69665e'];
  const greens=['#32492f','#566738','#475d35','#374f35','#6c7542'];
  function plan(kit,drive,farH,hash) {
    const data=A.regionData,height=terrain(farH),network=highwayPlan(kit,height);
    const land=[],water=[],roads=[],buildings=[],homes=[],trees=[];
    const rand=kit.rand(18371);
    function feature(row){
      const p=points(row,1);
      let x0=Infinity,z0=Infinity,x1=-Infinity,z1=-Infinity;
      for(const [x,z] of p){
        x0=Math.min(x,x0);x1=Math.max(x,x1);z0=Math.min(z,z0);z1=Math.max(z,z1);
      }
      return {kind:row[0],p,x0,x1,z0,z1};
    }
    for(const r of data.land)land.push(feature(r));
    for(const r of data.water)water.push(feature(r));
    for(const r of data.roads)roads.push(feature(r));
    function riverWidth(w){
      // Match the same way from the local and regional map exports.
      return water.find(b=>kit.dist(b.p[0],w.p[0])<2 && kit.dist(b.p.at(-1),w.p.at(-1))<2)?.kind ?? 14;
    }
    roads.sort((a,b)=>a.kind-b.kind);
    const byWater=kind=>kind==='water'?3:kind==='parking'?2:kind==='wood'||kind==='forest'?2:kind==='pitch'?1:0;
    land.sort((a,b)=>byWater(a.kind)-byWater(b.kind));
    const streets=new Map(),key=(x,z)=>Math.floor(x/64)*10000+Math.floor(z/64);
    // Keep the new trees and building detail out of the carriageways.
    for(const {p,kind} of [...roads,...water]){
      const pad=kind>14 ? kind*.68+16 : 24;
      for(let i=1;i<p.length;i++){
        const a=p[i-1],b=p[i];
        for(let x=Math.floor((Math.min(a[0],b[0])-pad)/64);x<=Math.floor((Math.max(a[0],b[0])+pad)/64);x++)
          for(let z=Math.floor((Math.min(a[1],b[1])-pad)/64);z<=Math.floor((Math.max(a[1],b[1])+pad)/64);z++){
            const k=x*10000+z;
            if(!streets.has(k))streets.set(k,[]);
            streets.get(k).push({a,b,w:kind>14?kind*.68:kind/2+1});
          }
      }
    }
    const clear=(x,z,r)=>!(streets.get(key(x,z))||[]).some(({a,b,w})=>kit.segDist([x,z],a,b)<r+w);
    for(const [x,z,w,d,deg] of data.homes){
      if(!drive.clear(x,z,Math.min(22,Math.hypot(w,d)*.46)))continue;
      const color=roofs[Math.floor(hash(x,z)*roofs.length)];
      homes.push({x,z,w,d,a:deg*rad,color});
    }
    for(const raw of data.buildings){
      const b=feature(raw),{x0,z0,x1,z1,kind}=b;
      b.x=(x0+x1)/2;b.z=(z0+z1)/2;
      const r=hash(b.x,b.z);
      b.h=kind===3?27:kind===2?10+6*r:kind===4?10+r*4:kind===1?7:5+r*4;
      b.color=kind===3?'#e2e1d9':kind===2?'#8b8076':kind===1?'#b8b3a7':
        ['#c3c1b6','#d7d6ce','#acaeaf','#ccccca'][Math.floor(r*4)];
      buildings.push(b);
    }
    const occupied=new Map();
    function reserve(x0,z0,x1,z1){
      for(let x=Math.floor((x0-11)/64);x<=Math.floor((x1+11)/64);x++)
        for(let z=Math.floor((z0-11)/64);z<=Math.floor((z1+11)/64);z++){
          const k=x*10000+z;
          if(!occupied.has(k))occupied.set(k,[]);
          occupied.get(k).push({x0,x1,z0,z1});
        }
    }
    for(const b of buildings)reserve(b.x0,b.z0,b.x1,b.z1);
    for(const {x,z,w,d,a} of homes){
      const c=Math.abs(Math.cos(a)),s=Math.abs(Math.sin(a));
      const dx=(w*c+d*s)*.45,dz=(d*c+w*s)*.45;
      reserve(x-dx,z-dz,x+dx,z+dz);
    }
    const open=(x,z,r)=>!occupied.get(key(x,z))?.some(b=>x+r>b.x0&&x-r<b.x1&&z+r>b.z0&&z-r<b.z1);
    const ponds=land.filter(b=>b.kind==='water');
    function dry(x,z){
      return !ponds.some(b=>x>=b.x0&&x<=b.x1&&z>=b.z0&&z<=b.z1&&kit.inside([x,z],b.p));
    }
    for(const {p,kind} of water){
      if(kind<30)continue;
      for(const [x,z] of kit.resample(p,16)){
        if(x< -9300||x>7900||z< -5200||z>5400) continue;
        for(let j=0;j<4;j++){
          const a=rand()*Math.PI*2,d=kind*.71+13+rand()*71;
          const tx=x+Math.sin(a)*d,tz=z+Math.cos(a)*d,r=4+rand()*6;
          if(near([tx,tz])||!clear(tx,tz,r)||!drive.clear(tx,tz,r)||!open(tx,tz,r)||!dry(tx,tz)) continue;
          trees.push({x:tx,z:tz,r,color:greens[Math.floor(rand()*greens.length)]});
        }
      }
    }
    // Groves along the residential blocks and wooded park trails.
    for(const {x,z,w,d,a} of homes){
      if(hash(x,z)>.39)continue;
      const r=3.5+3*hash(z,x);
      const tx=x+Math.cos(a)*(w/2+r+1),tz=z+Math.sin(a)*(w/2+r+1);
      if(open(tx,tz,r)&&clear(tx,tz,r)&&drive.clear(tx,tz,r)&&dry(tx,tz))trees.push({x:tx,z:tz,r,color:greens[Math.floor(rand()*5)]});
    }
    for(const b of land)if(['wood','forest','park'].includes(b.kind)){
      const count=Math.min(520,(b.x1-b.x0)*(b.z1-b.z0)/3800);
      for(let j=0;j<count;j++){
        const x=b.x0+(b.x1-b.x0)*rand(),z=b.z0+(b.z1-b.z0)*rand(),r=5+rand()*6;
        if(x< -9200||z< -4900||near([x,z])||!kit.inside([x,z],b.p)||!clear(x,z,r)||!drive.clear(x,z,r)||!open(x,z,r)||!dry(x,z))continue;
        trees.push({x,z,r,color:greens[Math.floor(rand()*5)]});
      }
    }
    // Draw in absolute world coordinates so the adjacent textures share
    // both river banks and the same road alignments.
    function paint(tile,x0,z0,size){
      const local=size<1000;
      const x1=x0+size,z1=z0+size;
      const visible=b=>b.x1>x0-150&&b.x0<x1+150&&b.z1>z0-150&&b.z0<z1+150;
      const here=(x,z)=>x>x0-70&&x<x1+70&&z>z0-70&&z<z1+70;
      const g=tile.getContext('2d'),k=tile.width/size;
      g.save();g.scale(k,k);g.translate(-x0,-z0);
      g.lineCap=g.lineJoin='round';
      function path(p){
        g.beginPath();g.moveTo(...p[0]);
        for(let i=1;i<p.length;i++)g.lineTo(...p[i]);
      }
      function line(p,w,col){
        path(p);g.strokeStyle=col;g.lineWidth=w;g.stroke();
      }
      function dot(x,z,r,c){
        g.fillStyle=c;g.beginPath();g.arc(x,z,r,0,2*Math.PI);g.fill();
      }
      const creeks=water.filter(visible);
      if(!local||x0===-3000||x1===3000||z0===-3000||z1===5250){
        for(const b of land)if(visible(b)){
          const {kind,p}=b;
          path(p);g.fillStyle=landColor[kind]||'#81805a';
          g.globalAlpha=kind==='water'?.98:.69;g.fill();g.globalAlpha=1;
          if(kind==='parking'){
            g.save();g.clip();
            g.fillStyle='#c5bda5';g.globalAlpha=.45;
            const random=kit.rand(Math.abs(b.x0*91+b.z0)+1);
            const cars=['#454957','#c7c9ca','#b0b4b8','#773e37','#343839'];
            for(let x=b.x0+6;x<b.x1;x+=19){
              g.fillStyle='#c5bda5';g.fillRect(x,b.z0,1,b.z1-b.z0);
              for(let z=b.z0+2;z<b.z1;z+=3.3)for(const dx of [-5,1]){
                if(random()>.54)continue;
                g.fillStyle=cars[Math.floor(random()*cars.length)];g.fillRect(x+dx,z,4.4,2.1);
              }
            }
            g.restore();
          }
          if(['wood','park','forest','scrub','farmland','construction','quarry','meadow','residential'].includes(kind)){
            g.save();g.clip();
            const random=kit.rand(123+Math.abs(Math.floor(b.x0*91+b.z0)));
            const dry=['construction','quarry','farmland','meadow'].includes(kind);
            const count=Math.min(1700,Math.floor((b.x1-b.x0)*(b.z1-b.z0)/900));
            g.globalAlpha=.46;
            for(let i=0;i<count;i++){
              const x=b.x0+random()*(b.x1-b.x0),z=b.z0+random()*(b.z1-b.z0);
              if(dry){g.fillStyle=random()<.5?'#ad885f':'#ceb882';g.fillRect(x,z,22+random()*48,7);}
              else dot(x,z,6+random()*18,greens[Math.floor(random()*5)]);
            }
            g.restore();
          }
        }
      }
      for(const {p,kind:w} of creeks){
        line(p,w*2.8,'rgba(49,70,37,.44)');
        line(p,w*1.65,'rgba(46,71,47,.74)');
      }
      if(!local){
        for(const {x,z,r,color} of trees)if(here(x,z))dot(x,z,r*1.8,color);
        for(const b of buildings)if(visible(b)){
          path(b.p);g.lineWidth=b.kind===4?45:17;g.strokeStyle=b.kind===3?'#b4ad9c':'#817f77';g.stroke();
        }
        for(const {x,z,w,d,a,color} of homes)if(here(x,z)){
          g.save();g.translate(x,z);g.rotate(a);
          g.fillStyle='#494b3e';g.fillRect(3-w/2,-d/2-4,w+2,d+2);
          g.fillStyle=color;g.fillRect(-w/2,-d/2,w,d);
          g.fillStyle='#ffffff17';g.fillRect(-w/2,-d/2,w,d/2);
          g.restore();

        }
        for(const b of buildings)if(visible(b)){
          g.save();g.translate(b.h*.45,-b.h*.6);
          path(b.p);g.fillStyle='#31343799';g.fill();g.restore();
          path(b.p);g.fillStyle=b.color;g.fill();
        }
      }
      for(const {p,kind:w} of creeks){
        line(p,w+5,'#77805c');
        line(p,w,'#315357');
        for(let j=1;j<p.length;j++) {
          const [x,z]=p[j];
          if(here(x,z))dot(x,z,w*(.48+.17*hash(x,z)),'#315357');
        }
      }
      if(!local){
        const ways=roads.filter(visible);
        for(const {p,kind:w} of ways)line(p,w+4,'#989284');
        for(const {p,kind:w} of ways)line(p,w,w>=11?'#54565a':'#737471');
        for(const {pts,half} of network.segments)line(pts,half*2+4,'#a9a391');
        for(const {nodes} of Object.values(drive.runs)){
          line(nodes.map(p=>[p.x+p.lift*.52,p.z-p.lift*.35]),nodes[0].left*2+4,'#34363888');
        }
      }
      g.restore();
    }
    return {height,network,paint,buildings,homes,trees,clear,roads,riverWidth};
  }

  function build(plan,{Acc,group,THREE,C,material,hash}){
    const {height,homes,buildings,network,trees,clear}=plan;
    const highway=new Acc(),large=new Acc(),blocks=new Map();
    const concrete=C('#bdb7aa'),dark=C('#45494b'),glass=C('#3b505e'),silver=C('#b2b6b7');
    const asphalt=C('#606367'),ivory=C('#d9d6c9'),brick=C('#ae8165');
    renderHighways(network,highway,C,height);
    function block(x,z){
      const a=Math.floor(x/1500)*1500+750,b=Math.floor(z/1500)*1500+750;
      const id=a*100000+b;
      if(!blocks.has(id))blocks.set(id,{x:a,z:b,mesh:new Acc(),houses:[],grove:[]});
      return blocks.get(id);
    }
    const detail=(x,z)=>block(x,z).mesh;
    function geometry(mesh){
      const geo=mesh.geometry();
      // The vertex color material has no texture coordinates.
      geo.deleteAttribute('uv');
      return geo;
    }
    // Only nearby blocks need sharp street edges. Split long segments
    // along the terrain grid before giving each strip to its local block.
    for(const {kind,p} of plan.roads){
      if(kind===14)continue;
      const side=A.util.offset(p,kind/2);
      for(let i=1;i<p.length;i++){
        const a=p[i-1],b=p[i],len=A.util.dist(a,b);
        if(len<1)continue;
        const count=Math.ceil(len/58);
        const nx=side[i-1][0]-a[0],nz=side[i-1][1]-a[1];
        const at=(t,d)=>{
          const x=a[0]+(b[0]-a[0])*t+(nx*(1-t)+(side[i][0]-b[0])*t)*d;
          const z=a[1]+(b[1]-a[1])*t+(nz*(1-t)+(side[i][1]-b[1])*t)*d;
          return [x,height(x,z)+.08,z];
        };
        for(let j=0;j<count;j++){
          const [x,,z]=at((j+.5)/count,0);
          if(near([x,z])||x< -9100||x>7800||z< -4920||z>5100)continue;
          detail(x,z).quad(at(j/count,1),at(j/count,-1),at((j+1)/count,-1),at((j+1)/count,1),asphalt,asphalt,up);
        }
      }
    }
    for(const b of buildings){
      const {x,z,p,kind,h}=b,roof=C(b.color),major=kind===3||kind===4;
      const mesh=major?large:detail(x,z),y=height(x,z)+h;
      const top=p.map(([x,z])=>[x,y,z]);
      const tris=THREE.ShapeUtils.triangulateShape(p.map(([x,z])=>new THREE.Vector2(x,z)),[]);
      for(const [i,j,k] of tris)mesh.tri(top[i],top[j],top[k],roof,roof,roof,up);
      const wall=kind===1||kind===2?brick:kind===3?silver:concrete;
      let longest=0,front=0;
      for(let i=0;i<p.length;i++){
        const j=(i+1)%p.length,[x,z]=p[i],[X,Z]=p[j];
        const len=Math.hypot(X-x,Z-z);
        if(kind===3 && len>25){
          const angle=Math.atan2(Z-z,X-x);
          large.box((X+x)/2,y-8,(Z+z)/2,len,.9,5,angle,glass);
          large.box((X+x)/2,y-18,(Z+z)/2,len,.9,2,angle,glass);
        }
        if(len>longest){longest=len;front=i;}
        const normal=[(X+x)/2-b.x,0,(Z+z)/2-b.z];
        mesh.quad([x,height(x,z)-1,z],[X,height(X,Z)-1,Z],top[j],top[i],wall,wall,normal);
      }
      if(!major)continue;
      // Clip rooftop equipment to the outer footprint, including notches.
      const local=detail(x,z);
      for(let X=b.x0+13;X<b.x1-8;X+=kind===3?24:34)
        for(let Z=b.z0+14;Z<b.z1-7;Z+=kind===3?32:38){
          if(!A.util.inside([X,Z],p)||p.some((q,i)=>A.util.segDist([X,Z],q,p[(i+1)%p.length])<7))continue;
          const vent=kind===3?large:local;
          vent.box(X,y,Z,kind===3?8:4,kind===3?14:3,1.4,0,silver,kind===3?C('#919998'):ivory);
        }
      const [ax,az]=p[front],[bx,bz]=p[(front+1)%p.length];
      const a=Math.atan2(bz-az,bx-ax),c=Math.cos(a),s=Math.sin(a);
      const dir=((ax-x)*s-(az-z)*c)>0?1:-1;
      const at=(d,v)=>[ax+d*c+dir*v*s,az+d*s-dir*v*c];
      const [fx,fz]=at(longest/2,.15);
      local.box(fx,y-3,fz,longest,.6,1.45,a,kind===3?glass:dark);
      if(kind!==4)continue;
      for(let d=8;d<longest-6;d+=9){
        const [dx,dz]=at(d,.25),[tx,tz]=at(d,9);
        const floor=height(dx,dz);
        local.box(dx,floor,dz,3.9,.7,4.8,a,dark);
        if(hash(dx,dz)>.62 && clear(tx,tz,9) && !A.util.inside([tx,tz],p)){
          local.box(tx,floor+.65,tz,2.7,14,3.25,a,silver,ivory);
          local.box(tx,floor,tz,2.4,11,.8,a,dark);
        }
      }
    }
    function house(mesh,{x,z,w,d,a,color}){
      // Preserve each mapped roof centre. Very irregular houses stay on
      // the painted tile rather than overhanging the next street.
      if(w>44||d>44||!clear(x,z,Math.hypot(w,d)*.44))return;
      const y=height(x,z);
      const c=Math.cos(a),s=Math.sin(a),h=3.8+hash(x,z)*2,roof=C(color);
      const pt=(u,v,H)=>[x+c*u-s*v,y+H,z+s*u+c*v];
      const e=w*.45,f=d*.45;
      mesh.box(x,y-.6,z,w*.87,d*.87,h+.6,a,concrete,roof);
      for(const sign of [-1,1]){
        mesh.quad(pt(-e,sign*f,h),pt(e,sign*f,h),pt(e,0,h+2),pt(-e,0,h+2),roof,roof,up);
        mesh.tri(pt(sign*e,-f,h),pt(sign*e,f,h),pt(sign*e,0,h+2),concrete,concrete,concrete,[sign*c,0,sign*s]);
      }
    }
    function tree(mesh,{x,z,r,color}){
      const y=height(x,z),c=C(color);
      const top=[x,y+r*1.9,z],base=[x,y+.1,z];
      const ring=[[x-r,y+r,z],[x,y+r,z+r],[x+r,y+r,z],[x,y+r,z-r]];
      for(let i=0;i<4;i++){
        const shoulder=p=>[x+(p[0]-x)*.65,y+r*1.65,z+(p[2]-z)*.65];
        const a=ring[i],b=ring[(i+1)%4];
        mesh.quad(a,b,shoulder(b),shoulder(a),c,c,up);
        mesh.triR(shoulder(a),shoulder(b),top,c,base);
        mesh.triR(ring[i],ring[(i+1)%4],base,c,top);
      }
    }
    for(const [name,mesh] of [['regional-highways',highway],['regional-warehouses',large]]){
      const object=new THREE.Mesh(geometry(mesh),material);
      object.name=name;group.add(object);
    }
    // At cruising height the same roofs, lots and trees are already in
    // the terrain texture. Empty far levels submit no geometry.
    // Convert one block at a time so thousands of gables and canopies
    // never coexist in the uncompressed triangle arrays.
    for(const h of homes)block(h.x,h.z).houses.push(h);
    for(const t of trees)block(t.x,t.z).grove.push(t);
    for(const [id,{x,z,mesh,houses,grove}] of blocks){
      blocks.delete(id);
      for(const h of houses)house(mesh,h);
      for(const t of grove)tree(mesh,t);
      if(!mesh.p.length)continue;
      const lod=new THREE.LOD(),close=new THREE.Mesh(geometry(mesh),material);
      lod.position.set(x,0,z);close.position.set(-x,0,-z);
      lod.addLevel(close,0);lod.addLevel(new THREE.Group(),2450,.10);
      lod.name='regional-block';group.add(lod);
    }
  }
  const places=[
    ['delvalle','SH 71 · SH 130','Del Valle interchange',[2860,470,1250],[3700,0,809],'toll east highway ramps sh130'],
    ['gigatexas','Gigafactory Texas','Colorado River',[3100,600,-955],[4185,0,-2070],'tesla giga texas factory'],
    ['mckinney','McKinney Falls State Park','Onion Creek',[-4102,780,3330],[-5455,0,2230],'park trails'],
    ['montopolis','Montopolis','East Riverside',[-4510,490,-2900],[-5050,0,-3510],'apartments neighborhood'],
    ['industrial','West industrial district','Burleson Road',[-3460,650,1350],[-4510,0,80],'warehouses loading yards']
  ].map(([id,name,sub,pos,at,also])=>({id,name,sub,x:at[0],z:at[2],y:25,r:270,
    near:650,far:3600,view:{pos,at,fov:45},also}));
  A.region={plan,build,terrain,highwayPlan,edgeRoad,places};
})();

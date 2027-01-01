/* Downtown to AUS. City routes and the existing airport survey use the same
   metre grid. Bridge profiles and lane counts are visual approximations. */
(function () {
  'use strict';
  const AUS = window.AUS, lane = 3.55;
  const clamp = t => Math.min(1, Math.max(0,t));
  const smooth = t => clamp(t)**2 * (3 - 2*clamp(t));
  const ground = x => AUS.downtown.level * clamp((-x-3250)/2750);
  const span = (v,a,b,run) => smooth(1-Math.max(a-v,0,v-b)/run);
  const view = {pos:[-8090,380,-1130],at:[-8480,5,-1660],fov:50};
  const directions = {S:'south',N:'north',E:'east',W:'west'};

  function plan(u, roads) {
    const paths = {...AUS.cityRoutes}, members = new Set(), runs = {};
    function field(...ids) {
      return ids.flatMap(id => {
        members.add(roads[id]);
        return roads[id].p;
      });
    }
    // Tie both carriageways to the airport highway at the survey vertices.
    const [wb,eb] = AUS.roads.highway(roads).runs;
    paths.east = paths.east.concat(field(215,1364,1366,1065,1066,1484,1807,2505,776,489,492,340,491));
    paths.west = field(1242,201,1486,759,1485,341,488,774,1518,1026,1027,1365,1806,757,400,1455,1456).concat(paths.west);
    paths.linkEast = field(1360);
    paths.linkWest = field(1359);
    // Riverside's divided section overlaps the west edge of the field data.
    field(336,339,337,267,268,264,262,263,265,266,338,760);
    paths.riverEast = paths.riverEast.concat(field(1768,1769,269));
    paths.riverWest = field(487,103,1783,486).concat(paths.riverWest);
    paths.to183 = field(822,104).reverse();

    // Cells hold one sample every 12 m. Include the half-step in the
    // clearance test so a tree or column cannot fit between samples.
    const grid = new Map(), key = (x,z) => Math.floor(x/64)*10000+Math.floor(z/64);
    function clear(x,z,r,ignore) {
      const n = Math.ceil((r+18)/64), k = key(x,z);
      for (let i=-n;i<=n;i++) for (let j=-n;j<=n;j++) {
        const cell = grid.get(k+i*10000+j);
        if (cell) for (const p of cell) {
          if (p.name!==ignore && (p.x-x)**2+(p.z-z)**2 < (r+p.w)**2+40) return false;
        }
      }
      return true;
    }
    for (const [name,path] of Object.entries(paths)) {
      const main = Object.values(directions).includes(name);
      const branch = name.length===2, split = name.startsWith('exit'), merge = name.startsWith('join');
      const count = main ? 3 : branch ? 1 : name==='riverside' ? 4 : 2;
      const raw = path.filter((p,i)=>!i || u.dist(p,path[i-1])>.01);
      const pts = u.resample(raw,12), end = pts.length-1;
      pts[0]=raw[0]; pts[end]=raw.at(-1);
      // Move the schematic OSM ramp origin out to the shoulder while
      // the ramp still shares pavement with the outside through lane.
      if (split || merge) {
        const axis=u.offset(pts,1);
        for (let i=0;i<=end;i++) {
          const d=split ? i : end-i;
          const right=5.8*(1-smooth((d-12)/18));
          pts[i]=pts[i].map((c,j)=>c-right*(axis[i][j]-c));
        }
      }
      // North of UT the surveyed upper/lower decks run close together.
      // Unstack them laterally for the model's three-lane cross section.
      if (name==='north' || name==='south') {
        const axis=u.offset(pts,1);
        for (let i=0;i<=end;i++) {
          const d=2.85*smooth((-pts[i][1]-7900)/390);
          pts[i]=pts[i].map((c,j)=>c-d*(axis[i][j]-c));
        }
      }
      const normal = u.offset(pts,1);
      const tie = name==='east' ? end : name==='west' ? 0 : -1;
      if (tie>=0) normal[tie] = tie ? eb.xy(0,1) : wb.xy(wb.pts.length-1,1);
      const nodes = [], width = lane*count/2+(main ? .92 : .72);
      let s=0;
      for (let i=0;i<=end;i++) {
        const [x,z]=pts[i];
        if (i) s+=u.dist(pts[i],pts[i-1]);
        const edge = tie<0 ? Infinity : 12*Math.abs(tie-i);
        let lift=0;
        if (name==='south' || name==='north') {
          lift = 8.6*span(z,-8160,-5020,225) + 7.2*span(z,-1720,-1430,205);
        } else if (name==='east' || name==='west') {
          lift = 7.5*(span(x,-2780,-2680,165)+span(x,-2281,-1860,185));
        } else if (name.startsWith('link')) {
          lift = 7.5*span(x,-2780,-2680,165);
        } else if (branch || split || merge) {
          // I-35 exits cross on the third level, SH 71 exits on the fourth.
          const high = branch ? 'EW'.includes(name[0]) : (split ? 'EW' : 'NS').includes(name.at(-1));
          const d = branch ? 1 : (split ? i : end-i)/end;
          lift = (high ? 20.6 : 13.9)*smooth((d-.16)/.84);
        }
        const right=width+lane*smooth((355-edge)/180);
        const y=ground(x)+.018+.15*smooth(edge/160)+lift;
        const p={x,z,y,s,lift,name,w:right,left:width,right,nx:normal[i][0]-x,nz:normal[i][1]-z};
        nodes.push(p);
        const k=key(x,z);
        if (!grid.has(k)) grid.set(k,[]);
        grid.get(k).push(p);
      }
      runs[name]={nodes,count,main,split,merge,branch};
    }
    // Also reserve the cross streets for the terrain lots and trees.
    for(const path of AUS.cityStreets) for(const [x,z] of u.resample(path,12)) {
      const k=key(x,z);
      if (!grid.has(k)) grid.set(k,[]);
      grid.get(k).push({x,z,w:7,name:'arterial'});
    }
    return {members,runs,clear,traffic:makeTraffic(u,runs,AUS.roads.highway(roads).traffic)};
  }

  const at = (p,d,h=0) => [p.x+p.nx*d,p.y+h,p.z+p.nz*d];
  // A mapped way often ends at a change of pavement or a bridge. Match
  // directed lanes at the same elevation and keep a single traffic clock
  // through the straightest continuation. Each lane has only one feeder.
  function streetTraffic(u,lanes){
    const starts=new Map(), next=new Map(), incoming=new Set(), seen=new Set();
    const key=p=>p.join(',');
    function alignment(a,b){
      const end=a.pts.at(-1), p=a.pts.at(-2), q=b.pts[1];
      return ((end[0]-p[0])*(q[0]-end[0])+(end[1]-p[1])*(q[1]-end[1])) /
        (u.dist(p,end)*u.dist(end,q)||1);
    }
    for(const a of lanes){
      if(a.rev){
        a.pts=a.pts.slice().reverse();
        if(a.hv)a.hv=a.hv.slice().reverse();
        if(a.offsets)a.offsets=a.offsets.slice().reverse();
      }
      const id=key(a.pts[0]);
      if(!starts.has(id))starts.set(id,[]);
      starts.get(id).push(a);
    }
    const joins=[];
    for(const a of lanes)for(const b of starts.get(key(a.pts.at(-1)))||[]){
      if(a.off!==b.off || a.base!==b.base ||
         Math.abs((a.hv?.at(-1)||0)-(b.hv?.[0]||0))>0.1)continue;
      const dot=alignment(a,b);
      if(dot>0.85)joins.push({a,b,dot});
    }
    for(const {a,b} of joins.sort((a,b)=>b.dot-a.dot)){
      if(next.has(a)||incoming.has(b))continue;
      next.set(a,b);
      incoming.add(b);
    }
    const result=[];
    // Start open chains first, then collect any closed circuits.
    for(const first of [...lanes.filter(l=>!incoming.has(l)),...lanes]){
      if(seen.has(first))continue;
      const line=[],hv=[],offsets=[];
      let cnt=0, a=first;
      for(;a&&!seen.has(a);a=next.get(a)){
        seen.add(a);
        cnt+=a.cnt;
        for(let i=line.length?1:0;i<a.pts.length;i++){
          line.push(a.pts[i]);
          hv.push(a.hv?.[i]??-0.01);
          offsets.push(a.offsets?.[i]??a.off);
        }
      }
      if(!cnt)continue;
      const loop=a===first;
      if(loop)line.pop();
      // Offset the polyline once. Applying a separate perpendicular to
      // every segment makes the car step sideways at each bend.
      const pts=u.offset(line,-1,loop).map((p,i)=>
        p.map((v,k)=>line[i][k]+(v-line[i][k])*offsets[i]));
      if(loop)pts.push(pts[0]);
      const cum=[0];
      for(let i=1;i<pts.length;i++)cum.push(cum[i-1]+u.dist(pts[i-1],pts[i]));
      result.push({pts,hv,cum,L:cum.at(-1),v:first.v,cnt,loop});
    }
    return result;
  }

  function makeTraffic(u,runs,airport) {
    const traffic=[];
    function add(points,v,stream) {
      // Same order as roads.highway. Continue the very same vehicles
      // across the airport tile, with one stream per physical lane.
      if (stream!=null) {
        const extension=airport[stream].map(([x,z,h])=>[x,h,z]);
        points=stream>=3 ? points.concat(extension) : extension.concat(points);
      }
      const pts=[],hv=[],cum=[];
      let L=0;
      for (const [x,y,z] of points) {
        const p=[x,z], ds=pts.length ? u.dist(p,pts.at(-1)) : 0;
        if (pts.length && ds<.05) continue;
        L+=ds; pts.push(p); hv.push(y); cum.push(L);
      }
      traffic.push({pts,hv,cum,L,off:0,rev:false,v,city:true,cnt:Math.round(L/176)});
    }
    const lanePath=(name,d)=>runs[name].nodes.map(p=>at(p,d));
    for (const name of Object.values(directions)) {
      const inner=name==='east' ? 5 : name==='west' ? 2 : null;
      add(lanePath(name,lane),29,inner);
      add(lanePath(name,0),26,inner==null ? null : inner-1);
    }
    // Reserve the outside lanes for cars changing highways. Cut by the
    // exact exit and merge positions, never respawn at the flyover ends.
    for (const route of ['SE','WN','NW','ES']) {
      const [from,to]=route;
      const exit=runs['exit'+from].nodes, join=runs['join'+to].nodes;
      function truncate(name,p,before) {
        const path=lanePath(name,-lane);
        const dist=q=>Math.hypot(q[0]-p.x,q[2]-p.z);
        const k=path.reduce((best,q,i)=>dist(q)<dist(path[best])?i:best,0);
        return before ? path.slice(0,k) : path.slice(k+1);
      }
      const shift=(nodes,back)=>nodes.map((p,i)=>at(p,(5.8-lane)*(1-smooth((back ? nodes.length-1-i : i)/8))));
      add([...truncate(directions[from],exit[0],true),...shift(exit,false),...lanePath(route,0),
        ...shift(join,true),...truncate(directions[to],join.at(-1),false)],21,route==='SE' ? 3 : route==='WN' ? 0 : null);
    }
    add([...lanePath('riverside',-lane/2),...lanePath('riverEast',-lane/2),...lanePath('to183',-lane/2)],15);
    add([...lanePath('to183',lane/2).reverse(),...lanePath('riverWest',-lane/2),...lanePath('riverside',lane/2).reverse()],14);
    return traffic;
  }

  function build({runs,clear},mesh,C) {
    const asphalt=C('#50545b'), stripe=C('#ecebe1'), amber=C('#ecb34d'), concrete=C('#aba89d'), side=C('#807f78');
    const up=[0,1,0], down=[0,-1,0];
    const lerp=(a,b,t)=>a.map((v,i)=>v+t*(b[i]-v));
    for (const [name,{nodes,count,split,merge,branch}] of Object.entries(runs)) {
      for (let i=1;i<nodes.length;i++) {
        const a=nodes[i-1], b=nodes[i];
        const quad=(p,q,r,s,c,n=up)=>mesh.quad(p,q,r,s,c,c,n);
        const open = (split && a.lift<.6) || (merge && b.lift<.6) ||
          (branch && (i<3 || i>nodes.length-3));
        quad(at(a,a.left),at(a,-a.right),at(b,-b.right),at(b,b.left),asphalt);
        const raised=Math.max(a.lift,b.lift)>.25;
        if (raised) quad(at(a,a.left,-1),at(a,-a.right,-1),at(b,-b.right,-1),at(b,b.left,-1),side,down);
        for (const sign of [-1,1]) {
          const l=sign>0 ? a.left : -a.right, r=sign>0 ? b.left : -b.right;
          if (!open) {
            quad(at(a,l-sign*.62,.06),at(a,l-sign*.84,.06),at(b,r-sign*.84,.06),at(b,r-sign*.62,.06),sign>0 ? amber : stripe);
          }
          if (!raised) continue;
          const n=[sign*a.nx,0,sign*a.nz], h=open?0:.76;
          quad(at(a,l,-1),at(a,l,h),at(b,r,h),at(b,r,-1),concrete,n);
          if (h) {
            const li=l-sign*.38, ri=r-sign*.38;
            quad(at(a,li,h),at(a,l,h),at(b,r,h),at(b,ri,h),stripe);
            quad(at(a,li),at(a,li,h),at(b,ri,h),at(b,ri),concrete,n.map(v=>-v));
          }
        }
        if (!open) for (let j=1;j<count+(a.right-a.left>3.25?1:0);j++) {
          const d=(count/2-j)*lane;
          const p=at(a,d-.095,.065),q=at(a,d+.095,.065),r=at(b,d+.095,.065),s=at(b,d-.095,.065);
          if (!d && (name==='riverside'||name==='to183')) quad(p,q,r,s,amber);
          else quad(p,q,lerp(q,r,.32),lerp(p,s,.32),stripe);
        }
        if (a.lift>2.6 && i%4===0 && clear(a.x,a.z,3,name) && !(a.x>-3000 && a.x<-1500)) {
          const rot=Math.atan2(a.nz,a.nx), base=ground(a.x)-.2;
          mesh.box(a.x,base,a.z,2,1.7,a.y-base-1.6,rot,concrete);
          mesh.box(a.x,a.y-1.75,a.z,a.w*1.55,1.9,.78,rot,side);
        }
      }
    }
  }
  AUS.cityRoads={plan,build,ground,view,streetTraffic};
})();

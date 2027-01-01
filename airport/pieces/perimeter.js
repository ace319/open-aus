/* Outside the AUS fence. Layouts follow the field footprints, with roof forms
   and dock orientations estimated from City of Austin 2023 orthophotos.
   All coordinates below are metres. No additional textures or scene objects. */
(function () {
  'use strict';
  const AUS = window.AUS;
  const { inside, segDist } = AUS.util;
  function obb(r) {
    let best = 0, bi = 0;
    for (let i = 0; i < r.length; i++) { const j = (i + 1) % r.length, l = Math.hypot(r[j][0] - r[i][0], r[j][1] - r[i][1]); if (l > best) { best = l; bi = i; } }
    const j = (bi + 1) % r.length, ux = (r[j][0] - r[bi][0]) / (best || 1), uz = (r[j][1] - r[bi][1]) / (best || 1), vx = -uz, vz = ux;
    let s0 = 1e9, s1 = -1e9, t0 = 1e9, t1 = -1e9;
    for (const p of r) { const s = p[0] * ux + p[1] * uz, t = p[0] * vx + p[1] * vz; s0 = Math.min(s0, s); s1 = Math.max(s1, s); t0 = Math.min(t0, t); t1 = Math.max(t1, t); }
    const A = (s1 - s0) / 2, B = (t1 - t0) / 2, s = (s0 + s1) / 2, t = (t0 + t1) / 2;
    return { cx: s * ux + t * vx, cz: s * uz + t * vz, ux, uz, vx, vz, A, B };
  }
  // Split stepped carports into runs along their longest edge. In particular,
  // the west lot has an office recessed into a notch in the fabric canopy.
  function runs(p, o) {
    const local = p.map(([x,z]) => [
      (x-o.cx)*o.ux + (z-o.cz)*o.uz, (x-o.cx)*o.vx + (z-o.cz)*o.vz
    ]);
    const area = Math.abs(local.reduce((sum,[u,v],i) => {
      const [x,y] = local[(i+1)%local.length];
      return sum + u*y - x*v;
    },0))/2;
    if (area > .94*4*o.A*o.B) return [o];
    const edges = local.map(([u])=>u).sort((a,b)=>a-b);
    const parts = [];
    for (let i=1;i<edges.length;i++) {
      const A = (edges[i]-edges[i-1])/2, mid = edges[i]-A;
      if (A < .65) continue;
      const cuts = [];
      local.forEach(([u,v],j)=>{
        const [x,y] = local[(j+1)%local.length];
        if ((u>mid)!==(x>mid)) cuts.push(v+(y-v)*(mid-u)/(x-u));
      });
      cuts.sort((a,b)=>a-b);
      for (let k=1;k<cuts.length;k+=2) {
        const B = (cuts[k]-cuts[k-1])/2;
        const [cx,,cz] = point(o,mid,cuts[k]-B,0);
        if (B>.65) parts.push({ ...o, A, B, cx, cz });
      }
    }
    return parts;
  }

  function plan(field) {
    // Fast Park's shelters and its office share the same generic building tag.
    const fast = field.landuse.find(l => l.kind === 'commercial' && inside([-400, -1810], l.p));
    const lots = field.parking.filter(l => l.kind === 'carports' && /^The Parking Spot /.test(l.name));
    if (fast) lots.push(fast);
    function classify(b, o) {
      const { cx, cz, A, B } = o;
      if (cx < -2600 && cx > -3000 && cz > 1700 && cz < 2450 && A > 65 && B > 20 && b.p.length === 4) {
        // The long building between the two truck yards faces northeast.
        const side = cz > 2140 && cz < 2270 ? -1 : 1;
        return { kind: 'dock', side: side * Math.sign(o.ux), o };
      }
      if (cz > -620 || A < 2.5 || B < 1.8) return;
      const lot = lots.find(l => inside([cx, cz], l.p)) ||
        (b.p.length >= 6 && A>=18 && B>=10 && lots.find(l => b.p.filter(p=>inside(p,l.p)).length >= Math.floor(b.p.length/2)));
      if (!lot) return;
      // Four end rows at Fast Park wrap around a corner. At the east
      // facility two long strips are tagged as buildings instead of roofs.
      const strip = B < 7 && A > 2.5*B;
      if (lot === fast && !(strip || (b.p.length >= 6 && A >= 18 && B>=10))) return;
      if (lot !== fast && b.kind !== 'roof' && !(strip && A>20)) return;
      const kind = /West$/.test(lot.name) ? 'tent' : 'metal';
      return { kind, o, runs: runs(b.p,o) };
    }
    return { lots, classify };
  }

  function point(o, u, v, y) {
    return [o.cx + u * o.ux + v * o.vx, y, o.cz + u * o.uz + v * o.vz];
  }
  function court({ o, side }) {
    const a = o.A + 8, front = side * (o.B + 30), back = -side * (o.B + 15);
    return [[-a, front], [a, front], [a, back], [-a, back]].map(([u,v]) => {
      const [x,,z] = point(o,u,v,0);
      return [x,z];
    });
  }

  function paint(g, feature, x0, z0, scale) {
    if (feature.runs) {
      for (const o of feature.runs) paint(g,{o,kind:feature.kind},x0,z0,scale);
      return;
    }
    const { o, kind, side } = feature, { A, B } = o;
    g.save();
    g.translate((o.cx - x0) * scale, (o.cz - z0) * scale);
    g.rotate(Math.atan2(o.uz, o.ux));
    g.scale(scale, scale * (side || 1));
    if (kind === 'dock') {
      g.fillStyle = '#747579';
      g.fillRect(-A-8, -B-15, 2*A+16, 2*B+45);
      g.fillStyle = '#aaa9a2';
      g.fillRect(-A, B, 2*A, 28);
      g.fillStyle = '#c8c5b7';
      for (let u = -A+7; u < A-7; u += 6) g.fillRect(u, B, 0.36, 16);
      for (let u = -A+3; u < A-3; u += 3) g.fillRect(u, -B-7, 0.23, 5);
      g.fillStyle = 'rgba(41,38,39,.34)';
      g.fillRect(-A-2, -B-1, 2*A+3, 2*B+5);
    } else {
      // Alternating rows of parked cars in deep shade, baked into the tile.
      g.fillStyle = '#363941';
      g.fillRect(-A, -B, A*2, B*2);
      const rows = Math.max(1, Math.round(2*B/5.5));
      const colors = ['#77797b','#4b5664','#774744','#adaeb0','#94918e','#252731'];
      for (let j=0; j<rows; j++) for (let i=0; i<Math.floor(2*A/2.8); i++) {
        const n = (i * 37 + j * 17 + Math.round(A)) % 29;
        if (n < 5) continue;
        g.fillStyle = colors[n % colors.length];
        g.fillRect(-A + 0.4 + 2.8*i, -B + (j+.5)*2*B/rows - 2, 2, 4);
      }
    }
    g.restore();
  }

  const up = [0,1,0];
  function shelter(mesh, feature, id, palette) {
    for (const o of feature.runs) roof(mesh,o,feature.kind,id,palette);
  }

  function roof(mesh, o, kind, id, { C, mulc, hash }) {
    const { A, B, vx, vz } = o;
    const P = (u,v,y) => point(o,u,v,y);
    const steel = C('#727b80'), shadow = C('#565b62'), eave = 3.25;
    const tent = kind === 'tent';
    const cols = Math.max(1, Math.round(A*2/(tent ? 11 : 16)));
    const rows = tent ? Math.max(1, Math.round(B*2/16)) : 1;
    const du = A*2/cols, dv = B*2/rows;
    for (let j=0; j<rows; j++) for (let i=0; i<cols; i++) {
      const u = -A + du*i, v = -B + dv*j, mid = v + dv/2;
      const tone = hash(id, j*101+i);
      const base = tent ? (tone < .24 ? '#dbad44' : '#dfd6bf') : '#c5c8c5';
      const fabric = mulc(C(base), .87 + .13*tone);
      const a = P(u,v,eave), b = P(u+du,v,eave), c = P(u+du,v+dv,eave), d = P(u,v+dv,eave);
      if (tent) {
        const peak = P(u+du/2,mid,eave+2.85);
        const corners = [a,b,c,d];
        for (let k=0;k<4;k++) mesh.tri(corners[k],corners[(k+1)%4],peak,fabric,fabric,mulc(fabric,1.16),up);
      } else {
        const rise = Math.min(.92, dv*.09);
        const l = P(u,mid,eave+rise), r = P(u+du,mid,eave+rise);
        mesh.quad(a,b,r,l,fabric,fabric,up);
        mesh.quad(d,c,r,l,fabric,fabric,up);
      }
      // Central columns leave both driving aisles open.
      const [x,,z] = P(u+du/2,mid,0);
      mesh.box(x,0,z,.25,.25,eave,Math.atan2(o.uz,o.ux),steel);
    }
    mesh.quad(P(-A,-B,eave),P(A,-B,eave),P(A,B,eave),P(-A,B,eave),shadow,shadow,[0,-1,0]);
    for (const side of [-1,1]) {
      const v = side*B;
      mesh.quad(P(-A,v,eave-.23),P(A,v,eave-.23),P(A,v,eave),P(-A,v,eave),steel,steel,[vx*side,0,vz*side]);
    }
  }

  // North of the ground mesh's high-resolution coverage. Continue Cargo
  // Avenue along its mapped centerline, with the driveways to the docks.
  const yards = [
    [[-1116,-1760],[-1110,-1793],[-1072,-1831],[-1035,-1823],[-1038,-1808],[-903,-1786],[-909,-1762],[-870,-1755],[-872,-1716],[-1058,-1748],[-1060,-1751]],
    [[-863,-1773],[-743,-1753],[-746,-1732],[-728,-1729],[-722,-1752],[-681,-1744],[-634,-1718],[-628,-1681],[-563,-1657],[-553,-1668],[-526,-1652],[-516,-1627],[-651,-1658],[-647,-1672],[-744,-1689],[-742,-1704],[-865,-1725]]
  ];
  function cargoAccess(field) {
    const main = field.roads.find(r=>r.name === 'Cargo Avenue');
    return field.roads.filter(r=>r === main || (r.kind === 'service' && r.p.some(([x,z])=>
      x>=-1112 && x<=-515 && z>=-1826 && z<=-1638 &&
      (yards.some(p=>inside([x,z],p)) || main?.p.some(([u,v])=>x===u && z===v)))));
  }
  function clearCargo(roads,x,z,radius,includeYards=true) {
    if (x < -1140 || x > -330 || z < -1900 || z > -1320) return true;
    if (includeYards && yards.some(p=>inside([x,z],p))) return false;
    return roads.every(r=>r.p.every((p,i)=>!i ||
      segDist([x,z],r.p[i-1],p) > radius+(r.name==='Cargo Avenue'?4:2.6)));
  }
  function cargoPavement(mesh, roads, { C, hash }, THREE) {
    const pavement = C('#777979'), asphalt = C('#53565b'), line = C('#d0c5a0');
    for (const polygon of yards) {
      const pts = polygon.map(([x,z])=>new THREE.Vector2(x,z));
      const vertices = polygon.map(([x,z])=>[x,.022,z]);
      for (const [i,j,k] of THREE.ShapeUtils.triangulateShape(pts,[]))
        mesh.tri(vertices[i],vertices[j],vertices[k],pavement,pavement,pavement,up);
    }
    // Short employee parking rows on the landside of the freight sheds.
    const colors = ['#344358','#993e30','#a3a8ae','#e2e2dc','#656d75'].map(C);
    const glass = C('#324758');
    for (const [x,z,n] of [[-1031,-1796,39],[-1033,-1785,39],[-843,-1766,30],[-1091,-1798,12],[-1085,-1780,10]]) {
      const angle = .17, ux = Math.cos(angle), uz = Math.sin(angle);
      const P = (u,v) => [x+ux*u-uz*v,.05,z+uz*u+ux*v];
      for (let i=0;i<n;i++) {
        const u = 2.9*i, [cx,,cz] = P(u,0);
        if (!clearCargo(roads,cx,cz,3,false)) continue;
        if (!yards.some(p=>[-1.45,1.45].every(d=>[-2.6,2.6].every(v=>{
          const [px,,pz] = P(u+d,v);
          return inside([px,pz],p);
        })))) continue;
        mesh.quad(P(u-1.45,-2.6),P(u-1.32,-2.6),P(u-1.32,2.6),P(u-1.45,2.6),line,line,up);
        if (hash(x,i)<.3) continue;
        const col = colors[Math.floor(hash(z,i)*colors.length)];
        mesh.box(cx,.16,cz,1.88,4.4,.84,angle,col);
        mesh.box(cx,1,cz,1.7,2.3,.55,angle,glass,col);
      }
    }
    for (const r of roads) {
      const main = r.name === 'Cargo Avenue';
      function band(left,right,y,color) {
        const l = AUS.util.offset(r.p,left), h = AUS.util.offset(r.p,right);
        const V = ([x,z])=>[x,y,z];
        for(let i=1;i<l.length;i++)
          mesh.quad(V(l[i-1]),V(l[i]),V(h[i]),V(h[i-1]),color,color,up);
      }
      band(main ? -4 : -2.6, main ? 4 : 2.6,main ? .06 : .035,asphalt);
      if (main) band(-.1,.1,.085,line);
    }
  }

  function cargoFronts(field) {
    const fronts = [];
    for (const b of field.buildings) {
      const [x,z] = b.p[0];
      if (x < -1080 || x > -540 || z < -1760 || z > -1620) continue;
      const center = obb(b.p);
      if (center.B < 10) continue;
      b.p.forEach(([x,z],i) => {
        const [x1,z1] = b.p[(i+1)%b.p.length];
        const len = Math.hypot(x1-x,z1-z);
        if (len<65 || (z1+z)/2 >= center.cz || Math.abs((z1-z)/(x1-x)-.172)>.015) return;
        const ux = Math.abs(x1-x)/len, uz = Math.abs(z1-z)/len;
        fronts.push({ kind:'cargo', side:-1, o:{ cx:(x1+x)/2, cz:(z1+z)/2, ux, uz, vx:-uz, vz:ux, A:len/2, B:0 } });
      });
    }
    return fronts;
  }

  function loadingBays(mesh, feature, id, roads, { C, hash }) {
    const { o, side } = feature, { A, B } = o;
    const P = (u,v,y) => point(o,u,side*v,y);
    const angle = Math.atan2(o.uz, o.ux);
    const rubber = C('#353a43'), door = C('#868e96'), glass = C('#395666'), trim = C('#56788a');
    function panel(u, v, width, low, high, color) {
      const sign = Math.sign(v)*side;
      mesh.quad(P(u-width/2,v,low),P(u+width/2,v,low),P(u+width/2,v,high),P(u-width/2,v,high),
        color,color,[o.vx*sign,0,o.vz*sign]);
    }
    // Check the whole length against local service roads, including adjacent tiles.
    const segments = [];
    for (const rd of roads) for (let i=1; i<rd.pts.length; i++) {
      const a = rd.pts[i-1], b = rd.pts[i];
      if (segDist([o.cx,o.cz],a,b) < A+B+40) segments.push([a,b,rd.w/2]);
    }
    function clear(u, v, length, width) {
      for (let i=0; i<=length; i++) {
        const [x,,z] = P(u,v+i,0);
        if (segments.some(([a,b,w]) => segDist([x,z],a,b) < w+width/2+.65)) return false;
      }
      return true;
    }
    const cargo = feature.kind === 'cargo';
    if (cargo) {
      // Respect the stepped north wall and stop before the service road.
      const slab = C('#97958f'), stripe = C('#d0cbb7');
      mesh.quad(P(-A,0,.045),P(A,0,.045),P(A,23,.045),P(-A,23,.045),slab,slab,up);
      for (let u=-A+7; u<A-6; u+=6) {
        mesh.quad(P(u,1,.07),P(u+.14,1,.07),P(u+.14,16,.07),P(u,16,.07),stripe,stripe,up);
      }
    }
    if (!cargo) panel(0,B+.22,A*2-1,8.6,9.3,trim);
    if (!cargo) panel(0,-B-.22,A*2-1,8.6,9.3,trim);
    for (let u=-A+10, i=0; u<A-9; u+=6,i++) {
      if (!cargo) panel(u,B+.28,3.7,.6,5.2,rubber);
      if (!cargo) panel(u,B+.32,3,1,4.75,door);
      if (!cargo && i%4===0) panel(u,-B-.28,16,1,4.2,glass);
      if (hash(id,i)>.42 || !clear(u,B+.5,14,2.6)) continue;
      const [x,,z] = P(u,B+7.25,0);
      const paint = C(hash(id,i+40)<.15 ? '#8296aa' : '#c9cccd');
      mesh.box(x,1.1,z,2.6,13.5,3.05,angle,paint,C('#e8e8e4'));
      for (const v of [B+3,B+11.8]) {
        const [wx,,wz] = P(u,v,0);
        mesh.box(wx,0,wz,2.35,1.65,1.12,angle,rubber);
      }
      panel(u,B+14.05,2.6,1.12,1.45,C('#ac4c3c'));
    }
    if (cargo) return;
    const cars = ['#374256','#6c3030','#a3a8ae','#e2e2dc','#656d75'].map(C);
    for (let u=-A+4.5,i=0; u<A-4; u+=3,i++) {
      if (hash(id,i+710)>.58 || !clear(u,-B-6.5,5,2)) continue;
      const [x,,z] = P(u,-B-4.1,0);
      const col = cars[Math.floor(hash(id,i+790)*cars.length)];
      mesh.box(x,.16,z,1.88,4.4,.84,angle,col);
      mesh.box(x,1,z,1.7,2.3,.55,angle,glass,col);
    }
  }

  // The mapped fence ends at the south terminal. Follow the property
  // line between Burleson and the patrol road around the 36L approach.
  function southFence(field) {
    const ring = field.aerodrome[0];
    const from = ring.findIndex(([x,z]) => x===-916.9 && z===3135.5);
    const to = ring.findIndex(([x,z]) => x===-1872.5 && z===2628);
    if (from<0 || to<=from) return [];
    return AUS.util.resample(AUS.util.offset(ring.slice(from,to+1),-.5),6);
  }

  // Keep the exterior roads in the tile meshes. The aerial texture has only
  // a few pixels across a road, particularly at the boundaries of map ways.
  function paveApproaches(roads, tileAt, { C }) {
    const { offset, dist, fillet } = AUS.util;
    const up = [0,1,0], asphalt = C('#48494b'), shoulder = C('#555553');
    const edge = C('#92897a'), white = C('#e0dfce'), yellow = C('#e5b341');
    const local = C('#5b5b59'), paved = new Map(), nodes = new Map();
    const marked = r => !['service','residential','unclassified'].includes(r.base) ||
      (r.base==='unclassified' && r.lanes>=2);
    const laneCount = r => r.lanes || Math.max(1,Math.round(r.w/3.6));
    const pocket = r => !r.oneway && laneCount(r)>2 && laneCount(r)%2 ? r.w/(2*laneCount(r)) : 0;
    const key = p => p.join(',');
    for (const rd of roads) {
      for (let i=0; i<rd.pts.length; i++) {
        const id = key(rd.pts[i]);
        if (!nodes.has(id)) nodes.set(id,[]);
        for (const j of [i-1,i+1]) {
          if (rd.out[Math.min(i,j)] && rd.pts[j]) nodes.get(id).push({rd,q:rd.pts[j]});
        }
      }
    }

    // A change in lane count need not be a junction. Share the cross-section
    // at map splits, then open the turn bay over the wider approach.
    function endInfo(rd,p,q) {
      const dx = q[0]-p[0], dz = q[1]-p[1], length = Math.hypot(dx,dz);
      let next, best = -.85, left = 0, right = 0, crossing = 0;
      for (const {rd:other,q:to} of nodes.get(key(p)) || []) {
        if (other===rd) continue;
        const x = to[0]-p[0], z = to[1]-p[1], scale = length*Math.hypot(x,z);
        if (!scale) continue;
        const dot = (dx*x+dz*z)/scale, cross = (dz*x-dx*z)/scale;
        const onward = rd.r.name ? rd.r.name===other.r.name :
          nodes.get(key(p)).length===2 && rd.base===other.base;
        if (dot<best && onward && rd.oneway===other.oneway) {
          next = {rd:other,to};
          best = dot;
        }
        if (Math.abs(cross)<.32) continue;
        const cut = (other.w/2+2.5)/Math.abs(cross);
        if (cross>0) left = Math.max(left,cut);
        else right = Math.max(right,cut);
        if (marked(other)) crossing = Math.max(crossing,cut);
      }
      return {next,left,right,crossing};
    }

    for (const rd of roads) {
      if (rd.elev) continue; // elevated spans have their own decks
      const main = marked(rd);
      let pts = rd.pts;
      if (!main && rd.out.every(Boolean) && pts.slice(1,-1).every(p=>nodes.get(key(p)).length===2)) {
        pts = fillet(pts,5,1.5).filter((p,i,a)=>!i || dist(p,a[i-1])>.01);
      }
      if (pts.length<2) continue;
      const last = pts.length-1;
      const start = endInfo(rd,pts[0],pts[1]), end = endInfo(rd,pts[last],pts[last-1]);
      const extended = [...pts];
      if (start.next) extended.unshift(start.next.to);
      if (end.next) extended.push(end.next.to);
      const left = offset(extended,1).slice(start.next?1:0);
      const half = rd.w/2, median = pocket(rd);
      const widthAt = join => join ? Math.min(half,join.rd.w/2) : half;
      const bayAt = join => join ? Math.min(median,pocket(join.rd)) : median;
      const total = AUS.util.length(pts);
      const change = join => widthAt(join)<half || bayAt(join)<median;
      const taper = Math.min(50,total/(change(start.next) && change(end.next) ? 2 : 1));
      // Store the same samples for the moving cars so a widening doesn't
      // reset the traffic clock or place vehicles in the centre turn lane.
      const profile = {pts:[],offsets:[],widths:[]};
      let distance = 0;
      function section(s) {
        const entry = change(start.next) && s<taper;
        const join = entry ? start.next : total-s<taper ? end.next : null;
        const t = join ? Math.max(0,1-(entry?s:total-s)/taper) : 0;
        const blend = t*t*(3-2*t);
        return {half:half+(widthAt(join)-half)*blend,bay:median+(bayAt(join)-median)*blend};
      }
      for (let i=0; i<last; i++) {
        const a = pts[i], b = pts[i+1], len = dist(a,b), origin = distance;
        distance += len;
        if (len<.01 || (pts===rd.pts && !rd.out[i])) continue;
        const tile = tileAt((a[0]+b[0])/2,(a[1]+b[1])/2) || tileAt(...a) || tileAt(...b);
        if (!tile) continue;
        const mesh = tile.acc;
        const from = i===0 ? start : endInfo(rd,a,b);
        const to = i===last-1 ? end : endInfo(rd,b,a);
        function point(s,d,y) {
          const t = s/len;
          const coord = k => (1-t)*(a[k]+d*(left[i][k]-a[k]))+t*(b[k]+d*(left[i+1][k]-b[k]));
          return [coord(0),y,coord(1)];
        }
        function strip(s,t,lo,hi,lo2,hi2,y,color) {
          if (t<=s) return;
          mesh.quad(point(s,lo,y),point(t,lo2,y),point(t,hi2,y),point(s,hi,y),color,color,up);
        }
        if (!main) {
          // Parking aisles have no gravel shoulder. Keep all access lanes
          // below the through pavement at shared entrances.
          if (rd.r.service!=='parking_aisle') strip(0,len,-half-.38,half+.38,-half-.38,half+.38,.004,edge);
          strip(0,len,-half,half,-half,half,.012,local);
          // Round off mapped dead ends. Don't extend a driveway across
          // grass to a nearby street that it doesn't actually meet.
          if (len>half && rd.r.service!=='parking_aisle') {
            for (const [p,sign] of [[a,-1],[b,1]]) {
              if (nodes.get(key(p))?.length!==1) continue;
              const end = sign<0 ? 0 : len;
              const cap = (radius,angle,y) => point(end+sign*radius*Math.sin(angle),radius*Math.cos(angle),y);
              for (let k=0;k<6;k++) {
                const angle = k*Math.PI/6, next = (k+1)*Math.PI/6;
                mesh.quad(point(end,0,.012),cap(half,angle,.012),cap(half,next,.012),point(end,0,.012),local,local,up);
              }
            }
          }
          for (const [join,sign] of [[from,1],[to,-1]]) {
            const cut = join.crossing;
            if (!cut || len<cut) continue;
            const s = d => sign>0 ? d : len-d;
            for (const side of [-1,1]) {
              const P = (d,w) => point(s(d),side*(half+w),.014);
              mesh.quad(P(cut-2,0),P(cut-2,2.4),P(cut,.6),P(Math.min(cut+3,len),0),local,local,up);
            }
            if (rd.base!=='service') {
              const d = sign*(half-.2), x = s(cut);
              strip(x-.18,x+.18,Math.min(0,d),Math.max(0,d),Math.min(0,d),Math.max(0,d),.036,white);
            }
          }
          continue;
        }
        // Paint a left-turn arrow only in a full-width centre pocket
        // leading into a cross street. Keep it behind the stop position.
        for (const [join,sign] of [[from,1],[to,-1]]) {
          const cut = join.crossing;
          if (!cut || len<cut+10 || !median) continue;
          const s = back => sign>0 ? cut+back : len-cut-back;
          if (section(origin+s(8)).bay<1.35) continue;
          if (rd.base==='unclassified') {
            const d = sign*(half-.25);
            strip(s(.4)-.2,s(.4)+.2,Math.min(0,d),Math.max(0,d),Math.min(0,d),Math.max(0,d),.04,white);
          }
          const P = (back,d) => point(s(back),sign*d,.04);
          const paint = (a,b,c,d) => mesh.quad(a,b,c,d,white,white,up);
          paint(P(8,.12),P(8,.44),P(4.2,.44),P(4.5,.12));
          paint(P(4.2,.44),P(3.4,-.32),P(3.85,-.32),P(4.5,.12));
          paint(P(2.55,-.24),P(3.6,-1.3),P(4.7,-.24),P(3.6,-.42));
        }
        const cuts = [0,len];
        for (let k=1;k<=6;k++) {
          if (change(start.next)) cuts.push(taper*k/6-origin);
          if (change(end.next)) cuts.push(total-taper*k/6-origin);
        }
        const split = [...new Set(cuts.filter(s=>s>=0 && s<=len))].sort((a,b)=>a-b);
        for (let j=1;j<split.length;j++) {
          const s = split[j-1], t = split[j];
          const f = section(origin+s), g = section(origin+t);
          if (t-s<.001) continue;
          function sample(x,shape) {
            const [px,,pz] = point(x,0,0);
            profile.pts.push(x===0 ? a : x===len ? b : [px,pz]);
            profile.offsets.push(1.8+shape.bay);
            profile.widths.push(shape.half);
          }
          if (!profile.pts.length) sample(s,f);
          sample(t,g);
          const verge = rd.base==='motorway' || rd.base==='trunk' ? 2 : 1;
          for (const [extra,y,color] of [[verge+.45,.016,edge],[verge,.021,shoulder],[0,.026,asphalt]]) {
            strip(s,t,-f.half-extra,f.half+extra,-g.half-extra,g.half+extra,y,color);
          }
          // Trim each edge on its own side of a T. At a crossing, leave
          // the full intersection clear of longitudinal paint.
          function line(d,e,color,begin,finish,dashed=false) {
            const lo = Math.max(s,begin), hi = Math.min(t,len-finish);
            if (hi<=lo) return;
            const at = x => d+(e-d)*(x-s)/(t-s);
            const paint = (a,b) => strip(a,b,at(a)-.09,at(a)+.09,at(b)-.09,at(b)+.09,.04,color);
            if (!dashed) return paint(lo,hi);
            for (let x=12*Math.floor((lo+origin)/12)-origin;x<hi;x+=12) paint(Math.max(x,lo),Math.min(x+3,hi));
          }
          for (const side of [-1,1]) {
            const edgeColor = rd.oneway && side>0 ? yellow : white;
            line(side*(f.half-.12),side*(g.half-.12),edgeColor,
              side>0?from.left:from.right,side>0?to.right:to.left);
            if (!rd.oneway) line(side*(f.bay+.16),side*(g.bay+.16),yellow,from.crossing,to.crossing);
          }
          const n = laneCount(rd);
          if (rd.oneway) {
            for (let k=1;k<n;k++) line(f.half*(2*k/n-1),g.half*(2*k/n-1),white,from.crossing,to.crossing,true);
          } else {
            for (let k=1;k<Math.floor(n/2);k++) for (const side of [-1,1]) {
              const d = f.bay+k*3.6, e = g.bay+k*3.6;
              if (d>=f.half-.2 && e>=g.half-.2) continue;
              line(side*Math.min(d,f.half-.12),side*Math.min(e,g.half-.12),white,from.crossing,to.crossing,true);
            }
          }
        }
      }
      paved.set(rd,profile);
    }
    return paved;
  }

  AUS.perimeter = { southFence, paveApproaches, obb, plan, court, paint, shelter, loadingBays, cargoFronts, cargoAccess, cargoPavement, clearCargo };
})();

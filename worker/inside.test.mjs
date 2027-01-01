import test from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from '../vendor/three-r160/three.module.min.js';

// The plan of the inside comes from the building itself, so build the real one, without a screen.
globalThis.window = {};
for (const f of ['airport/data','airport/field','airport/kit','airport/surface','airport/pieces/terminal','airport/inside/shops','airport/inside/interiors','airport/inside/concourse','airport/inside/plan','plane/aircraft']) await import('../'+f+'.js');
for (const t of ['b737','a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines']) await import('../plane/types/'+t+'.js');
const { AUS, Aircraft, FLEET } = window;
const { gates } = AUS.computePark(FLEET,Aircraft,AUS.plan);
AUS.pieces.terminal.build({ THREE, gates, data:AUS.data, field:AUS.field, group:{ add(){} },
  kit:{ ...AUS.util, mats:{ yellow:{} }, canvasTexture:()=>({ repeat:{ set(){} } }), mesh:()=>({}) } });
const { outline, doors } = AUS.terminal, plan = AUS.inside.plan(outline,doors);
plan.settle();

test('every gate with a door upstairs is inside, with a clear place to stand by its window', () => {
  assert.equal(plan.gates.length,36);
  assert.ok(!plan.gates.some(g=>g.ref==='13'),'Gate 13 boards from its own building at ramp level');
  for (const g of plan.gates) {
    const l = plan.lookout(g);
    assert.ok(l && plan.free(l.x,l.z) && plan.indoors(l.x,l.z),'Gate '+g.ref);
    assert.ok(Math.hypot(l.x-g.p[0],l.z-g.p[1])<32,'Gate '+g.ref+' stands near its own door');
  }
});

test('empty gates frame their own cab and parked flights use a window with a walkable viewpoint', async () => {
  await import('../airport/pieces/bridges.js');
  const bridges = AUS.pieces.bridges.plan(gates).map(b=>({ref:b.ref, link:b.site.link[0], R:b.R, C:b.C}));
  for (const gate of plan.gates) {
    const bridge = bridges.find(b=>b.ref===gate.ref);
    const empty = plan.lookout(gate, null, bridges);
    assert.deepEqual(empty.at, bridge.C, 'Gate '+gate.ref);
    const [nx,nz] = gate.n;
    const aircraft = [gate.p[0]-nx*40, gate.p[1]-nz*40, nx,nz,36];
    for (const view of [empty,plan.lookout(gate, aircraft, bridges)]) {
      assert.ok(plan.free(view.x,view.z) && plan.indoors(view.x,view.z), 'Gate '+gate.ref);
      assert.ok(view.fov>=30 && view.fov<=58,'Gate '+gate.ref+' uses the gate lens');
    }
  }
});

test('a jet bridge in the way moves the viewpoint to where the aircraft shows', () => {
  const g = plan.gates.find(q=>q.ref==='28'), out = d=>[g.p[0]-g.n[0]*d,g.p[1]-g.n[1]*d], c = out(34);
  const plane = [...c,g.n[0],g.n[1],36], open = plan.lookout(g,plane);
  assert.equal(open.shown,1);
  // a tunnel right across the way out from that spot
  const side = [-g.n[1],g.n[0]], at = [open.x-g.n[0]*8,open.z-g.n[1]*8], R = [at[0]-side[0]*2,at[1]-side[1]*2], C = [at[0]+side[0]*2,at[1]+side[1]*2];
  const moved = plan.lookout(g,plane,[{ link:R,R,C }]);
  assert.ok(Math.hypot(moved.x-open.x,moved.z-open.z)>1.5 && moved.shown>0.8);
});

test('anyone can walk from every gate to every other, and never out through a wall', () => {
  const from = plan.lookout(plan.gates[0]);
  for (const g of plan.gates) {
    const l = plan.lookout(g), way = plan.path([from.x,from.z],[l.x,l.z]);
    assert.ok(way,'a way to Gate '+g.ref);
    for (const [x,z] of way) assert.ok(plan.indoors(x,z),'Gate '+g.ref);
    let x = l.x, z = l.z;
    for (let i = 0; i < 160; i++) { [x,z] = plan.step(x,z,g.n[0]*-0.5+Math.sin(i)*0.2,g.n[1]*-0.5); assert.ok(plan.indoors(x,z),'pushing at Gate '+g.ref); }
  }
});

test('ceilings stay under the roofs, also when the roofs are lowered', () => {
  const lower = { ...outline, tops:{ ...outline.tops, hall:20.4, strip:11.2, link:14, land:13.9, west:11.1, spine:15.4, old:11.2, nave:21.8, node:15 } };
  for (const o of [outline,lower]) {
    const p = AUS.inside.plan(o,doors), { H, tops } = p;
    for (const [inside,roof] of [['end','end'],['spine','spine'],['hall','hall'],['old','old'],['nave','nave'],['node','node']]) assert.ok(H[inside]<tops[roof] && H[inside]>p.LOW,inside);
    for (const w of p.walls) for (const q of w.win) assert.ok(q[3]<=w.top && q[2]<q[3]);
  }
});

test('the aerial camera slides along the terminal and never goes in', () => {
  const keepOut = AUS.keepOut(outline), clear = { x:-430, y:60, z:200 };
  assert.equal(keepOut(clear,clear),clear,'open air is left alone');
  for (let k = 0; k < 400; k++) {
    const a = k*2.4, x = -860+(k*37)%840, z = -20+Math.sin(k)*12;
    let last = { x:x+Math.sin(a)*140, y:k%3?8:80, z:z+Math.cos(a)*140 };
    last = keepOut(last,null);
    for (let i = 0; i < 40; i++) {
      last = keepOut({ x:last.x+(x-last.x)*0.15, y:last.y*0.85, z:last.z+(z-last.z)*0.15 },last);
      assert.ok(!(plan.indoors(last.x,last.z) && last.y<plan.roofAt(last.x,last.z)),'from '+Math.round(a*57)+' degrees at '+x);
    }
  }
});

test('every shop, restroom and checkpoint stands inside, apart from the others and near the gate the airport gives', () => {
  const { places, bar } = plan, names = places.filter(p=>p.ink).map(p=>p.name);
  assert.equal(names.length,50);
  assert.equal(new Set(names).size,50,'no name twice');
  const corners = p => [[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>{ const c=Math.cos(p.a), s=Math.sin(p.a), x=u*p.w/2, z=v*p.d/2; return [p.x+x*c+z*s,p.z-x*s+z*c]; });
  const apart = (A,B) => [[A,B],[B,A]].some(([P,Q])=>P.some((a,i)=>{ const b=P[(i+1)%4], n=[b[1]-a[1],a[0]-b[0]], on=R=>R.map(q=>q[0]*n[0]+q[1]*n[1]), p=on(P), q=on(Q); return Math.max(...p)<=Math.min(...q)+0.2 || Math.max(...q)<=Math.min(...p)+0.2; }));
  places.forEach((p,i)=>{
    assert.ok(plan.indoors(p.x,p.z),p.name+' is inside');
    for (const q of places.slice(i+1)) assert.ok(apart(corners(p),corners(q)),p.name+' and '+q.name);
    assert.ok(Math.hypot(p.x-bar.x,p.z-bar.z)>10,p.name+' and Parkside');
    if (p.gate) { const g = plan.gates.find(q=>q.ref===p.gate); assert.ok(Math.hypot(g.p[0]-p.x,g.p[1]-p.z)<50,p.name+' by Gate '+p.gate); }
  });
});

test('the Chronicle and Jugo share the same island without moving its outer edges', () => {
  const juice = plan.places.find(p => p.name === 'Jugo');
  const paper = plan.places.find(p => p.name === 'Austin Chronicle');
  assert.ok(Math.abs(juice.x - juice.w / 2 + 117.2) < 0.01);
  assert.ok(Math.abs(paper.x + paper.w / 2 + 100.2) < 0.01);
  assert.ok(juice.both && paper.both && juice.w < paper.w);
  assert.ok(paper.x - paper.w / 2 - (juice.x + juice.w / 2) < 0.25);
});

test('Gate 17 keeps the island ends and access on both sides of the two storefronts', () => {
  const lounge = plan.places.find(p => p.name === 'Departure Lounge');
  const berry = plan.places.find(p => p.name === 'Berry Austin');
  assert.ok(Math.abs(lounge.x - lounge.w / 2 + 383.2) < 0.01);
  assert.ok(Math.abs(berry.x + berry.w / 2 + 366.4) < 0.01);
  const gap = berry.x - berry.w / 2 - (lounge.x + lounge.w / 2);
  assert.ok(Math.abs(gap - 0.4) < 0.01 && lounge.w > berry.w);
  for (const shop of [lounge, berry]) {
    assert.ok(shop.both);
    for (const side of [-1, 1]) {
      const z = shop.z + side * (shop.d / 2 + 2);
      assert.ok(plan.free(shop.x, z) && plan.path([-430,18], [shop.x,z]), shop.name);
    }
  }
});

test('anyone can walk up to every shop, and no shop stands in front of a gate', () => {
  for (const p of plan.places.filter(q=>q.ink)) {
    const f = plan.front(p);
    assert.ok(f && plan.free(f.x,f.z) && plan.path([-430,18],[f.x,f.z]),p.name);
  }
  for (const g of plan.gates) for (const out of [1.5,3,4.5]) assert.ok(!plan.taken(g.p[0]+g.n[0]*out,g.p[1]+g.n[1]*out,1),'Gate '+g.ref);
});

test('the view from a gate steps aside when a pier between the windows stands in the way', () => {
  const g = plan.gates.find(q=>q.ref==='28'), plane = [g.p[0]-g.n[0]*34,g.p[1]-g.n[1]*34,g.n[0],g.n[1],36], open = plan.lookout(g,plane);
  const d = Math.hypot(open.at[0]-open.x,open.at[1]-open.z), pier = [open.x+(open.at[0]-open.x)/d*2,open.z+(open.at[1]-open.z)/d*2];
  plan.piers.push(pier);
  const moved = plan.lookout(g,plane); plan.piers.pop();
  assert.ok(Math.hypot(moved.x-open.x,moved.z-open.z)>1 && moved.shown>0.8);
});

test('fixed jet bridge links stop at the gate wall, outside the boarding lanes', async () => {
  await import('../airport/pieces/bridges.js');
  for (const b of AUS.pieces.bridges.plan(gates)) {
    const d = doors.find(q => q.ref === b.ref);
    if (!d) continue;
    const [x,z] = b.site.link[0];
    const inset = (d.wall[0]-x)*d.out[0] + (d.wall[1]-z)*d.out[1];
    assert.ok(inset <= 0.021, 'Gate '+b.ref+' intrusion '+inset);
  }
});

test('furnished concourse keeps signs on the shared sheet and every gate and retail aisle accessible', async (t) => {
  await import('../airport/inside/model.js');
  // Exercise the production geometry and atlas packing without a GPU or a DOM.
  const gradient = () => ({ addColorStop() {} });
  const ctx = { createLinearGradient: gradient, createRadialGradient: gradient,
    measureText: s => ({ width: s.length * 20 }) };
  for (const method of 'arc beginPath clip fill fillRect fillText lineTo moveTo quadraticCurveTo rect restore rotate save scale stroke strokeText translate'.split(' ')) ctx[method] = () => {};
  globalThis.document = { createElement: () => ({ getContext: () => ctx }) };
  t.after(() => { delete globalThis.document; });
  const p = AUS.inside.plan(outline, doors);
  p.settle();
  const model = AUS.inside.build(THREE, p, { lite: true });
  const signs = model.group.children.filter(m => m.name.startsWith('inside-sign|'));
  assert.ok(signs.length);
  const sheet = signs[0].material.map.image;
  assert.ok(model.used <= sheet.height, `signs occupy ${model.used} of ${sheet.height} rows`);
  assert.ok(sheet.width * sheet.height <= 2048 * 3072);
  assert.ok(model.suitcases > 0 && model.people > model.suitcases);
  assert.ok(model.kiosks.length > 0);
  for (const kiosk of model.kiosks) assert.ok(!p.free(...kiosk), 'advertising pillar is solid');

  assert.ok(model.cases.length >= 3, 'vending machines and coffee shop cooler');
  for (const q of model.cases) assert.ok(!p.free(...q), 'refrigerated case is solid');

  const { deck, lowerGate } = p;
  const vending = model.cases.filter(([x,z]) => x > -195 && x < -185 && z < -45);
  assert.equal(vending.length, 2, 'vending flanks Mini Market');
  assert.ok(!p.free(-190.85,-44.1) && !p.free(-190,-46.36), 'souvenir rack and shelves are solid');
  assert.ok(p.path(lowerGate.view, [-190,-44]), 'approach the pop-up from Gate 13');

  assert.equal(lowerGate.ref, '13');
  assert.ok(p.free(...lowerGate.view) && p.path([-470, 18], lowerGate.view), 'lower-level entrance');
  const floors = model.group.children.filter(m => m.name.startsWith('inside-floor|'));
  const terrazzoAt = (x, z) => new THREE.Raycaster(new THREE.Vector3(x, p.FLOOR + 1, z),
    new THREE.Vector3(0, -1, 0)).intersectObjects(floors, false).length;
  for (const s of [-1, 1]) {
    const lip = lowerGate.x + s * lowerGate.length / 2;
    assert.equal(terrazzoAt(lip - s * 0.2, lowerGate.z), 0, 'opening at escalator');
    assert.ok(terrazzoAt(lip + s * 0.2, lowerGate.z), 'floor continues outside opening');
  }
  const approach = [lowerGate.x + lowerGate.length / 2 + 1.4, lowerGate.z];
  assert.ok(p.free(...approach) && p.path(lowerGate.view, approach));
  assert.ok(!p.clear(approach, [lowerGate.x, lowerGate.z]), 'cannot step into escalator well');
  assert.ok(!p.free(lowerGate.x, lowerGate.z));
  const { mouth, lanes, room, destination, podium } = lowerGate;
  assert.ok(room.ceiling > room.floor + p.EYE);
  assert.ok(lowerGate.free(...destination) && p.free(...destination), 'same position is walkable on both floors');
  assert.equal(p.riseAt(...destination), 0);
  assert.equal(p.FLOOR + p.riseAt(...destination, true), room.floor);
  const divider = lowerGate.move(mouth + 1, lowerGate.z, false, -11, 0);
  assert.ok(!divider[2] && divider[0] > lowerGate.lip, 'center rail blocks entry between lanes');
  assert.ok(!lowerGate.free(podium.x, podium.z));
  for (const [x,, z] of lowerGate.seats) assert.ok(!lowerGate.free(x, z));
  const farAisle = [-194.5, -35.5];
  assert.ok(lowerGate.path(destination, farAisle), 'can cross the lounge past the escalator rails');
  for (const [from, to, down] of [[lowerGate.view, destination, true], [farAisle, lowerGate.view, false]]) {
    const route = lowerGate.route(from, to, !down, down);
    assert.ok(route);
    let prev = from, below = !down, switches = 0;
    for (const point of route) {
      assert.ok((below ? lowerGate : p).clear(prev, point), 'clear path on current level');
      if (point[2] !== undefined) {
        assert.equal(point[0], mouth);
        assert.ok(lanes.includes(point[1]));
        assert.equal(point[2], down);
        below = point[2];
        switches++;
      }
      prev = point;
    }
    assert.equal(switches, 1);
  }
  for (const z of lanes) {
    const start = mouth + 0.8;
    const tap = lowerGate.route(lowerGate.view, [lowerGate.x, z], false, true);
    assert.equal(tap.find(q => q[2])?.[1], z, 'tap enters the selected escalator');
    assert.ok(lowerGate.free(lowerGate.x, z) && !p.free(lowerGate.x, z));
    assert.equal(p.riseAt(lowerGate.x, z), 0, 'upper floor stays independent');
    const descent = lowerGate.move(start, z, false, -11, 0);
    assert.equal(descent[2], true);
    assert.equal(p.FLOOR + p.riseAt(...descent), room.floor);
    const back = lowerGate.move(...descent, 11, 0);
    assert.ok(!back[2] && Math.abs(back[0] - start) < 0.01);
    assert.equal(lowerGate.move(mouth, z, true, 0.1, 0)[2], false);
    const sideways = lowerGate.move(lowerGate.x, z, true, 0, 5);
    assert.ok(Math.abs(sideways[1] - z) <= 0.25, 'cannot step through a rail');
  }
  const foot = [deck.start - 3.7, deck.stairZ], balcony = [deck.x, deck.z - 3.6];
  const height = deck.y - p.FLOOR;
  assert.ok(p.path([-470, 18], foot), 'stairs reachable from the concourse');
  assert.ok(p.path(foot, balcony) && p.path(balcony, foot), 'upper deck reachable in both directions');
  assert.ok(deck.centerZ(deck.end) > deck.centerZ(deck.start) + 1, 'stairs curve toward the deck');
  assert.equal(p.riseAt(...foot), 0);
  assert.equal(p.riseAt(...balcony), height);
  for (let i = 0; i <= deck.steps; i++) {
    const x = deck.start + i * deck.tread + (i > deck.steps / 2 ? deck.landing : 0);
    const z = deck.centerZ(x);
    assert.ok(p.free(x, z));
    const elevation = p.riseAt(x, z);
    assert.ok(Math.abs(elevation - height * i / deck.steps) < 1e-6, 'stair ' + i);
    assert.ok(p.FLOOR + elevation + 2 < p.roofAt(x, z));
  }
  const mid = (deck.start + deck.end) / 2;
  for (const side of [-1, 1]) {
    const q = p.step(mid, deck.centerZ(mid), 0, side * 6);
    assert.ok(Math.abs(q[1] - deck.centerZ(mid)) < deck.width / 2, 'cannot step through a handrail');
    assert.equal(p.riseAt(...p.step(...balcony, side * 12, 0)), height, 'cannot step off balcony');
  }
  for (const [x, z] of deck.tables) assert.ok(!p.free(x, z), 'solid dining table');
  const shops = p.places.filter(p=>p.ink);
  assert.equal(shops.filter(shop=>shop.aisle).length,16);
  for (const shop of shops) {
    assert.ok(shop.design && shop.stock && shop.accent,shop.name);
    if (!shop.aisle) continue;
    for (const n of shop.faces) {
      if (Math.abs(n[0]*shop.faces[0][0]+n[1]*shop.faces[0][1])<0.7) continue;
      const point = depth => [shop.x+n[0]*(shop.d/2-depth),shop.z+n[1]*(shop.d/2-depth)];
      assert.equal(p.shopAt(...point(1.5)),shop);
      assert.ok(p.free(...point(1.5)),shop.name+' aisle');
      assert.ok(p.clear(point(0),point(shop.deep-1.7)),shop.name+' approach');
      assert.ok(!p.free(...point(shop.deep-0.35)),shop.name+' back cabinet');
    }
  }
  assert.deepEqual(model.displays.map(d=>d.gate.ref), p.gates.map(g=>g.ref));
  for (const d of model.displays) {
    assert.ok(d.reader, 'pass reader at Gate '+d.gate.ref);
    for (const narrow of [false, true]) {
      const q = p.deskView(d,narrow);
      assert.ok(q && p.free(...q) && p.path([-470,18],q), 'desk access at Gate '+d.gate.ref);
    }
  }
  const flight = AUS.inside.departure({gate:'8', flight:{ident:'DAL2062',live:true,row:{
    outbound:'DAL1406',outboundTo:'JFK',outboundAt:Date.parse('2026-12-28T02:20:00Z'),
    outboundEstimate:Date.parse('2026-12-28T02:45:00Z')
  }}});
  assert.deepEqual([flight.number,flight.to,flight.time,flight.status], ['DL1406','JFK','8:20 PM','Est. 8:45 PM']);
  assert.equal(AUS.inside.departure({gate:'8',flight:{ident:'DAL2062',from:'ATL'}}),null);
  assert.equal(AUS.inside.departure({gate:'8',flight:{ident:'DAL2062',row:{outbound:'DAL1406',outboundCities:['JFK','BOS']}}}),null);
  const atGate = ref => ref === '8' ? flight : null;
  const labels=[];
  ctx.fillText=(s,x,y)=>{ if (y<800 && (x<1466 || y<402)) labels.push(s); };
  assert.equal(model.screens(atGate,[flight]),true);
  for (const field of [flight.number,flight.city]) {
    assert.equal(labels.filter(s=>s===field).length,2,'flight panel and boarding door agree');
  }
  assert.ok(labels.includes(flight.time) && labels.includes(flight.status));
  labels.length=0;
  assert.equal(model.screens(()=>null,[]),true);
  assert.ok(!labels.includes(flight.number) && labels.includes('Awaiting flight'));
  assert.equal(model.screens(atGate,[flight]),true);
  assert.equal(model.screens(atGate,[flight]),false,'unchanged displays avoid a texture upload');
  // A flight with several stops keeps every city, on two lines, on the gate screen and the door.
  const measure=ctx.measureText, stopsAt=['Albuquerque','Phoenix','Portland','San Diego'];
  ctx.measureText=t=>({width:String(t).length*12});
  labels.length=0;
  model.screens(ref=>ref==='8'?{...flight,city:stopsAt.join(' / ')}:null,[]);
  for(const line of ['Albuquerque / Phoenix /','Portland / San Diego']) assert.equal(labels.filter(s=>s===line).length,2,line);
  labels.length=0;
  model.screens(ref=>ref==='8'?{...flight,city:'Reno / Elko'}:null,[]);
  assert.equal(labels.filter(s=>s==='Reno / Elko').length,2,'short pairs stay on one line');
  ctx.measureText=measure;
  const time = Date.parse('2026-12-29T17:41:00Z');
  const rows = AUS.inside.boardRows(Array.from({length:209}, (_,i)=>({
    number:'WN'+i,code:'JFK',gate:'8',status:'On Time',at:time+(i-1)*60000
  })),time+59000);
  assert.equal(rows.length,208);
  assert.equal(rows[0].time,'11:41 AM');
  const mixed = rows.map((r,i)=>({...r,gate:'8A',city:i%2?'Albany':'Zürich'})).reverse();
  const byGate=AUS.inside.nextByGate([...mixed,{...mixed[0],number:'WN0',at:time-1,status:'Canceled'}]);
  assert.equal(byGate.get('8A').number,'WN1','the next eligible flight wins even when its destination sorts last');
  const stops=AUS.inside.nextByGate([mixed[0],{...mixed[0],to:'BOS',city:'Boston'}]);
  assert.equal(stops.get('8A').city,'Albany / Boston');
  assert.equal(mixed[0].city,'Albany');
  const expected=[...rows.filter((_,i)=>i%2),...rows.filter((_,i)=>!(i%2))].map(f=>f.number.slice(2));
  const capacities=[96,72,84];
  for(let turn=0;turn<=Math.ceil(rows.length/72);turn++){
    const printed=capacities.map(()=>[]);
    ctx.fillText=(s,x,y)=>{
      if(y<800) return;
      const bank=y>=1536?2:x<1168?0:1;
      // Only flight numbers are all digits in this fixture.
      if(/^\d+$/.test(s)) printed[bank].push(s);
    };
    model.screens(ref=>byGate.get(ref),mixed,turn,undefined,time);
    capacities.forEach((size,i)=>{
      const start=turn%Math.ceil(rows.length/size)*size;
      assert.deepEqual(printed[i],expected.slice(start,start+size),'alphabetical page '+turn+' capacity '+size);
    });
    assert.equal(mixed[0].number,'WN208','the source list stays intact');
  }
  // The large boards are the only departure lists: nothing is drawn beside the gate screens.
  const beside=[], stamps=[];
  ctx.fillText=(s,x,y)=>{if(x>=1466 && y>=402 && y<726) beside.push(s); if(y>=800) stamps.push(s);};
  const short = rows.slice(0,12);
  model.screens(atGate,short,0,undefined,time);
  assert.deepEqual(beside,[]);
  assert.ok(stamps.includes('December 29, 2026   11:41 AM'));
  assert.equal(model.screens(atGate,short,0,undefined,time+60000),true,'the footer clock advances on an unchanged board');
  for (const g of p.gates) {
    const at = p.lookout(g);
    assert.ok(at && p.free(at.x, at.z) && p.path([-470, 18], [at.x, at.z]), 'Gate ' + g.ref);
  }
});

test('baggage claim routes around every belt and keeps cases on continuous loops', async () => {
  await import('../airport/inside/baggage.js');
  const hall=plan.baggagePlan(), start=[-460.35,-34.85];
  assert.ok(hall.free(...start));
  assert.equal(hall.belts.length,8);
  for (const p of hall.columns) assert.ok(!hall.free(...p));
  for (const b of hall.belts) {
    assert.ok(!hall.free(b.x,b.z));
    const front=[b.x,b.z+9], back=[b.x,b.z-9];
    assert.ok(hall.path(start,front));
    assert.ok(!hall.clear(front,back));
    const route=hall.path(front,back);
    assert.ok(route.length>1);
    let prev=front;
    for(const next of route){
      assert.ok(hall.clear(prev,next));
      prev=next;
    }
    assert.ok(hall.step(...front,0,-20)[1]>b.z+b.half+b.radius);
    const lap=4*b.half+2*Math.PI*b.radius;
    for(let d=-lap;d<=lap;d+=.05){
      const [x,z,yaw]=AUS.inside.beltAt(b,d);
      const [u,v]=AUS.inside.beltAt(b,d+.001);
      assert.ok(!hall.free(x,z));
      assert.ok(Math.hypot(u-x-.001*Math.cos(yaw),v-z+.001*Math.sin(yaw))<1e-6);
    }
  }
});

test('arrivals gallery connects both ways through each escalator without shortcuts over the railings', () => {
  const hall=plan.baggagePlan(), {gallery:g,south}=hall;
  for(const x of g.banks){
    assert.ok(!hall.free(x,g.top));
    assert.ok(!hall.free(x+g.half+1,south));
    for(const lane of [x-g.lane,x+g.lane]){
      const top=[lane,south+1], exit=[lane,g.foot-2];
      assert.ok(hall.clear(top,exit) && hall.clear(exit,top));
      assert.equal(hall.rise(...top),g.height);
      assert.equal(hall.rise(...exit),0);
      for(let z=g.foot;z<g.top;z+=.25){
        assert.ok(hall.rise(lane,z+.25)>hall.rise(lane,z));
        assert.ok(hall.rise(lane,z+.25)-hall.rise(lane,z)<.15);
        const [stopped]=hall.step(lane,z,6,0);
        assert.ok(Math.abs(stopped-lane)<=.51);
      }
      assert.ok(hall.path(exit,[-460.8,-56]));
    }
  }
});

test('a suitcase comes through the wall, slides onto a vacant slot and only resets inside the return', async () => {
  await import('../airport/inside/baggage.js');
  const {delivery,caseAt}=AUS.inside;
  for(const b of plan.baggagePlan().belts){
    const track=delivery(b), {lap,period}=track;
    const pose=d=>caseAt(b,track,d);
    const opening=pose(-lap/2);
    assert.ok(opening.hidden && opening.z>b.wall);
    const start=pose(-lap*.45);
    assert.ok(!start.hidden && start.z<b.wall && start.y>3);
    const returned=pose(1.5*lap-.01);
    assert.ok(Math.abs(returned.x-b.x)<.02 && Math.abs(returned.z-b.z-b.half-b.radius)<.02);
    let prev=start;
    for(let d=-lap*.45;d<1.5*lap;d+=.02){
      const p=pose(d);
      assert.ok(Math.hypot(p.x-prev.x,p.y-prev.y,p.z-prev.z)<.03);
      if(d<0) assert.ok(p.y<=prev.y+.00001);
      prev=p;
    }
    for(let d=0;d<period/17;d+=.05){
      const cases=Array.from({length:17},(_,i)=>pose(d+i*period/17));
      for(const [i,a] of cases.entries()) for(const c of cases.slice(i+1)){
        assert.ok(Math.hypot(a.x-c.x,a.y-c.y,a.z-c.z)>1);
      }
    }
  }
});

test('ticket lobby and international arrivals connect to their own escalator landings', () => {
  const hall = plan.baggagePlan(), { gallery, arrivals } = hall;
  const lobby = [-478, -25], entry = [arrivals.bank + gallery.lane, hall.south + 1];
  assert.ok(hall.free(...lobby) && hall.free(...entry));
  assert.equal(hall.bankAt(lobby[0]), gallery.banks[1]);
  assert.equal(hall.bankAt(entry[0]), arrivals.bank);
  assert.ok(!hall.clear(lobby,entry), 'separate upper galleries');
  for (const key of ['benches','counters','kiosks','checkpoints','queues','pillars']) {
    for (const f of arrivals[key]) assert.ok(!hall.free(f.x,f.z),key);
  }
  for (const bank of gallery.banks) {
    const top = [bank+gallery.lane,hall.south+1];
    const landing = [top[0],gallery.foot-4.5];
    assert.ok(hall.clear(top,landing));
    assert.equal(hall.rise(...top),gallery.height);
    assert.equal(hall.rise(...landing),0);
    if (bank!==arrivals.bank) {
      const toSteps = hall.path(lobby,top);
      assert.ok(toSteps && toSteps.every(p=>hall.rise(...p)===gallery.height));
    }
  }
});

test('international arrivals walk through passport control, carousel 8 and the exit past 7', () => {
  const hall = plan.baggagePlan(), { arrivals, gallery } = hall;
  const points = [[arrivals.bank+1,gallery.foot-4.5],[-353.5,-46],[-369,-54],[-389,-56]];
  const crossings = [];
  let prev = points[0];
  for (const target of points.slice(1)) {
    assert.ok(hall.free(...target));
    const route = hall.path(prev,target);
    assert.ok(route);
    for (const next of route) {
      assert.ok(hall.clear(prev,next));
      for (const wall of [arrivals.entrance,arrivals.exit]) {
        if(prev[0]>wall && next[0]<=wall) {
          const t=(wall-prev[0])/(next[0]-prev[0]);
          crossings.push([wall,prev[1]+t*(next[1]-prev[1])]);
        }
      }
      assert.equal(hall.rise(...next),0);
      prev = next;
    }
    assert.ok(Math.hypot(prev[0]-target[0],prev[1]-target[1])<.4);
  }
  assert.deepEqual(crossings.map(p=>p[0]),[arrivals.entrance,arrivals.exit]);
  assert.ok(Math.abs(crossings[0][1]+46)<2 && Math.abs(crossings[1][1]+56)<2);
  assert.ok(!hall.clear([-364,-50],[-366,-50]));
  assert.ok(!hall.clear([-384,-46],[-386,-46]));
});

test('pickup sidewalk connects all public doors, the shuttle island and both garage crossings',()=>{
  const p=plan.baggagePlan(),{curb:c,north}=p;
  assert.equal(c.posts.map(a=>a.letter).join(''),'ABCDEFGHIJKLM');
  for(const o of [...c.stops,...c.posts,...c.desks]) assert.ok(!p.free(o.x,o.z));
  for(const x of c.doors){
    const start=[x,north+3],finish=[x,north-3];
    assert.ok(p.clear(start,finish) && p.clear(finish,start));
    assert.ok(!p.clear([x+3,north+3],[x+3,north-3]));
    assert.ok(p.path(finish,[-455,-56]));
  }
  for(const x of c.crossings){
    assert.ok(p.clear([x,north-4],[x,c.garage+2]));
    assert.ok(p.path([-455,-56],[x,c.garage+2]));
  }
  for(let x=c.west+1;x<c.east;x+=.5){
    if(!c.crossings.some(l=>Math.abs(l-x)<2.5)) {
      assert.ok(!p.free(x,c.edge-4) && !p.free(x,c.island-5));
    }
  }
  assert.ok(!p.free(-375,north-1));
  for(const b of p.belts) {
    const goal=[b.x,b.z-10.6];
    assert.ok(p.free(...goal));
    assert.ok(p.path([-455,-63],goal));
  }
});

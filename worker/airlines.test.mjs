import test from 'node:test';
import assert from 'node:assert/strict';

globalThis.window = {};
for (const file of ['airport/data','airport/field','airport/kit','airport/traffic','airport/departures','plane/aircraft']) await import('../'+file+'.js');
for (const type of ['b737','a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines']) {
  await import('../plane/types/'+type+'.js');
}
await import('../airport/commercial.js');
await import('../airport/flight-board.js');
await import('../airport/pieces/bridges.js');
await import('../airport/pieces/trainer.js');
const { AUS, FLEET, Aircraft, AUS_PASSENGER_AIRLINES: carriers } = window;
const { assignments } = AUS.flightBoard;
const { park } = AUS.computePark(FLEET,Aircraft);
const gates = park.filter(p=>p.gate);
const options = AUS.computePark(FLEET,Aircraft,AUS.gateOptions).park;
const arrival = { gateIn:'06', operator:'WN', ident:'WN123', type:'B738', registration:'N123', actualIn:'2026-10-14T12:00Z', to:'AUS' };
const board = (arrivals,departures=[]) => ({airport:'AUS',fetched:'2026-10-14T12:10Z',arrivals,departures});

test('the simulation offers 19 passenger liveries and parks one aircraft per occupied gate', () => {
  assert.equal(Object.keys(carriers).length,19);
  assert.equal(options.length,AUS.gateOptions.length);
  assert.equal(gates.length,19);
  assert.equal(AUS.field.gates.length-gates.length,18);
  assert.equal(new Set(options.map(p=>p.gate)).size,27);
  assert.deepEqual(new Set(options.map(p=>p.livery)), new Set(Object.keys(carriers)));
  assert.equal(new Set(gates.map(p=>p.gate)).size,gates.length);
  assert.equal(park.length,30);
  for (const p of [...park,...options]) assert.ok(p.spec.liveries[p.livery], p.type + ' ' + p.livery);
  for (const key of ['iata','icao']) assert.equal(new Set(Object.values(carriers).map(a=>a[key])).size,19);
  for (const p of park.filter(p=>['bizjet','b763f','c208'].includes(p.type))) assert.ok(!carriers[p.livery]);
});

test('United Express titles clear the doors and windows on both sides of each jet', () => {
  for (const spec of [FLEET.e175, FLEET.crj7]) {
    const words = [];
    spec.liveries.united.titles({
      spec, tail: d => spec.length - d, text() {}, onSide() {},
      across: (side, s, dx) => s - side * dx,
      letters(side, s, y, word, cap, width) {
        words.push({ side, word, s, y, width, cap });
        const [door, w] = spec.doors[0];
        assert.ok(s - width / 2 > door + w + 0.3, spec.name);
        assert.ok(y > spec.windows[0].y1, spec.name);
        assert.ok(s + width / 2 < (spec.exits?.[0]?.s ?? spec.doors[1][0]), spec.name);
      }
    });
    for (const side of [1, -1]) {
      const pair = words.filter(w => w.side === side).sort((a, b) => side * (b.s - a.s));
      assert.deepEqual(pair.map(w => w.word), ['UNITED', 'EXPRESS']);
      assert.equal(pair[0].cap, pair[1].cap);
      assert.equal(pair[0].y, pair[1].y);
      const gap = Math.abs(pair[0].s - pair[1].s) - (pair[0].width + pair[1].width) / 2;
      assert.ok(gap > 0.1 && gap < 0.6, spec.name);
    }
  }
});

test('Porter logos sit below the cockpit and cabin glass on both sides of the E195-E2', () => {
  const spec = FLEET.e295, livery = spec.liveries.porter;
  const sides = [];
  livery.body({
    spec, L: spec.length, below() {}, region() {},
    onSide(side, s, y, draw) {
      const nose = s < spec.doors[0][0];
      const bottom = nose ? Math.min(...spec.cockpit.flat().map(p => p[1]).filter(Number.isFinite)) : spec.windows[0].y0;
      const points = [];
      const point = (x, dy) => points.push([s - side * x, y + dy]);
      draw({ beginPath() {}, moveTo: point, lineTo: point, closePath() {}, fill() {} });
      assert.ok(points.length && points.every(([, h]) => h < bottom));
      if (!nose) assert.ok(points.every(([x]) => x > spec.doors[0][0] + spec.doors[0][1] && x < spec.exits[0]));
      sides.push([side, nose]);
    }
  });
  assert.deepEqual(sides, [[-1, false], [-1, true], [1, false], [1, true]]);
});

test('simulated gate clusters and shared gate choices match the AUS layout', () => {
  const byCarrier = name => options.filter(p=>p.livery===name).map(p=>Number(p.gate));
  assert.deepEqual(byCarrier('delta'), [8,9,11,12]);
  assert.deepEqual(byCarrier('southwest'), [14,15,16,18,19,21,22]);
  assert.deepEqual(byCarrier('american'), [24,26,28,30]);
  assert.deepEqual(byCarrier('united'), [25,29,31]);
  assert.deepEqual(byCarrier('alaska'), [32]);
  const at = gate => options.filter(p=>Number(p.gate)===gate).map(p=>p.livery);
  assert.deepEqual(at(2), ['klm','ba','aeromexico','aircanada','viva']);
  assert.deepEqual(at(3), ['ba','lufthansa']);
  assert.deepEqual(at(34), ['westjet','suncountry']);
  assert.deepEqual(at(37), ['frontier','porter']);
});

test('every gate choice fits its modeled jet bridge', () => {
  for (const row of AUS.gateOptions) {
    const layout = AUS.computePark(FLEET,Aircraft,[row]);
    const [p] = layout.park;
    assert.ok(p.bridge,row.gate);
    const bridge = AUS.pieces.bridges.plan(layout.gates).find(b=>b.ref===row.gate);
    assert.equal(bridge.type,row.type);
    assert.deepEqual(bridge.warnings,[],row.gate+' '+row.livery);
  }
});

test('a recorded gate overrides the usual airline and may be empty in the simulation', () => {
  const rows = assignments(board([arrival,{...arrival,gateIn:'10',registration:'N456'}]));
  assert.deepEqual(rows.map(r=>[r.gate,r.stand,r.livery]),[['6',16,'southwest'],['10',11,'southwest']]);
  assert.deepEqual(AUS.computePark(FLEET,Aircraft,rows).park.map(p=>p.gate),['6','10']);
});

test('IATA and ICAO flight codes select compatible paint on the reported aircraft', () => {
  for (const p of options) {
    const carrier = carriers[p.livery];
    for (const operator of [carrier.iata,carrier.icao]) {
      const [row] = assignments(board([{...arrival,operator,ident:operator+'67',gateIn:p.gate,type:p.type.toUpperCase()}]));
      assert.equal(row.livery,p.livery);
      assert.equal(row.type,p.type);
      const [parked] = AUS.computePark(FLEET,Aircraft,[row]).park;
      assert.equal(parked.gate,p.gate);
      assert.equal(parked.spec.registration,'N123');
      assert.notEqual(p.spec.registration,'N123');
    }
  }
});

test('a departure, superseding arrival or ambiguous assignment clears a stale match', () => {
  const later = '2026-10-14T12:04Z';
  assert.deepEqual(assignments(board([arrival],[{gateOut:'6',actualOut:later}])),[]);
  assert.deepEqual(assignments(board([arrival],[{registration:'N123',actualOut:later}])),[]);
  assert.deepEqual(assignments(board([arrival,{...arrival,actualIn:later,operator:'XX'}])),[]);
  assert.deepEqual(assignments(board([arrival,{...arrival,registration:'N456',ident:'WN456'}])),[]);
  assert.deepEqual(assignments(board([{...arrival,type:'A320'}])),[]);
  assert.deepEqual(assignments(board([{...arrival,type:'C208'}])),[]);
});

test('no placements for taxiing, scheduled, stale, canceled, diverted or future flights', () => {
  for (const change of [{actualIn:null},{status:'Landed / Taxiing'},{cancelled:true},{diverted:true},
    {actualIn:'2026-10-14T10:00Z'},{actualIn:'2026-10-14T12:30Z'},{to:'DFW'}]) {
    assert.deepEqual(assignments(board([{...arrival,...change}])),[]);
  }
});

test('all 36 boarding bridges face the apron, regardless of the original line direction', () => {
  const source=structuredClone(AUS.field.bridges);
  const layout=AUS.computePark(FLEET,Aircraft,[]);
  const bridges=AUS.pieces.bridges.plan(layout.gates);
  assert.equal(bridges.length,36);
  assert.equal(new Set(bridges.map(b=>b.ref)).size,36);
  assert.deepEqual(layout.gates.filter(g=>!g.bridge).map(g=>g.ref),['13']);
  for (const {ref,p,bridge} of layout.gates.filter(g=>g.bridge)) {
    assert.ok(AUS.util.dist(p,bridge.gateEnd)<6,ref);
    assert.ok(AUS.util.dist(p,bridge.doorEnd)>10,ref);
    assert.deepEqual(bridge.path[0],bridge.gateEnd);
    assert.deepEqual(bridge.path.at(-1),bridge.doorEnd);
  }
  assert.deepEqual(AUS.field.bridges,source);
});

test('west gates dock recorded aircraft to their own bridges and release before pushback', () => {
  const fixtures=[['27','AA','american'],['35','G4','allegiant'],['36','UA','united'],['37','F9','frontier']];
  const rows=assignments(board(fixtures.map(([gateIn,operator])=>({
    ...arrival,gateIn,operator,type:'A320',registration:'N'+gateIn,ident:operator+gateIn
  }))));
  const layout=AUS.computePark(FLEET,Aircraft,rows);
  const bridges=AUS.pieces.bridges.plan(layout.gates);
  const runway=AUS.trafficRoute(AUS.field);
  for(const [gate,,carrier] of fixtures) {
    const plane=layout.park.find(p=>p.gate===gate);
    assert.equal(plane.livery,carrier);
    const bridge=bridges.find(b=>b.ref===gate);
    assert.ok(bridge.docked);
    assert.deepEqual(bridge.warnings,[],gate);
    assert.deepEqual(bridge.ac.nose,plane.nose);
    const route=AUS.departures.route(plane,runway);
    assert.equal(route.sample(0).phase,'Retracting jet bridge');
    assert.equal(route.sample(route.events.clear).bridge,1);
  }
});

test('the retired 727 stays on the closed strip and out of the operating fleet', () => {
  const {x,z,heading,airframe} = AUS.trainer;
  const spec = airframe(FLEET.b738);
  assert.equal(spec.registration,'N487FE');
  assert.ok(!Object.values(FLEET).some(t=>t.registration===spec.registration));
  assert.equal(spec.engines.reduce((n,e)=>n+(e.mirror===false?1:2),0),3);
  assert.equal(spec.wing.stations.at(-1).z*2,32.92);
  const tip = spec.stabilizer.at(-1);
  assert.ok(Math.abs(tip.s+tip.c-46.68)<0.01);
  assert.ok(heading>90 && heading<180);
  const angle = (heading-90)*Math.PI/180;
  const cos = Math.cos(angle), sin = Math.sin(angle);
  for (const leg of spec.gear) for (const side of [-1,1]) {
    const d = spec.origin-leg.s;
    const wheel = [x+d*cos-side*leg.z*sin,z+d*sin+side*leg.z*cos];
    assert.ok(AUS.util.segDist(wheel,...AUS.closedStrip.axis)<22);
  }
});

test('United paint stays at passenger gates and leaves private and cargo stands alone', () => {
  const united = park.filter(p => p.livery === 'united');
  assert.deepEqual(united.map(p => [p.gate, p.type]), [['25', 'a320'], ['29', 'b39m']]);
  for (const plane of united) assert.equal(plane.spec.liveries.united.label, 'United Airlines');
  assert.equal(park.find(p => p.stand === 52).livery, 'house');
  assert.equal(park.find(p => p.standPoint === 40).livery, 'house');
});

test('every selectable aircraft pushes back from its stand and joins the runway route smoothly', () => {
  const runway=AUS.trafficRoute(AUS.field);
  const offsets=AUS.moving.map(([,,start])=>runway.events[start] ?? start);
  assert.deepEqual(options.filter(p=>p.livery==='ba').map(p=>[p.gate,p.type]).sort(),[['2','b772'],['3','a35k']]);
  for (const p of options) {
    const label=p.gate+' '+p.livery;
    const path=AUS.departures.route(p,runway);
    assert.ok(path,label);
    const {clear,release,taxi,join,takeoff}=path.events;
    const start=path.sample(0), push=path.sample(clear+4);
    assert.deepEqual([start.x,start.z,start.yaw,start.speed],[p.pos[0],p.pos[2],p.rotY,0],label);
    assert.equal(path.sample(clear).bridge,1);
    assert.ok(push.tug && (push.x-start.x)*p.dir[0]+(push.z-start.z)*p.dir[1]<0,label);
    assert.equal(path.sample(release+1).phase,'Starting engines');
    assert.equal(path.sample(taxi).engine,1);
    assert.equal(path.sample(taxi).tug,false);
    assert.equal(path.sample(taxi+2).phase,'Taxiing to 18L');
    let prev=start;
    for(let t=0.1;t<=join+0.1;t+=0.1) {
      const now=path.sample(t);
      assert.ok(Math.hypot(now.x-prev.x,now.z-prev.z)<1.2,label+' at '+t);
      prev=now;
    }
    const merged=path.sample(join), target=runway.sample(runway.join);
    assert.ok(Math.hypot(merged.x-target.x,merged.z-target.z)<0.001,label);
    assert.ok(path.sample(takeoff+22).height>45 && !path.sample(takeoff+22).gear,label);
    const wait=AUS.departures.slot(path,runway,0,offsets);
    assert.notEqual(wait,null,label);
    if (wait) {
      const delayed=AUS.departures.route(p,runway,wait);
      const holding=delayed.sample(clear+wait/2);
      assert.deepEqual([holding.x,holding.z,holding.bridge,holding.phase],[start.x,start.z,1,'Awaiting pushback']);
      assert.equal(delayed.events.clear,clear+wait);
      assert.equal(delayed.sample(takeoff+wait+22).gear,false);
    }
    assert.equal(AUS.departures.clear(path,[{departure:{path,t:0}}]),false);
  }
});

test('schedule replay takes the earliest eligible departure at each gate and respects estimated time', () => {
  const ba={from:'AUS',to:'LHR',type:'B772',ident:'BA186',operator:'BA',gateOut:'02',
    scheduledOut:'2026-10-14T12:55Z',estimatedOut:'2026-10-14T13:05Z'};
  const data={...board([]),scheduledDepartures:[
    {...ba,ident:'BA999',estimatedOut:'2026-10-14T14:10Z'},ba,
    {...ba,gateOut:'3',cancelled:true},{...ba,gateOut:'4',actualOut:'2026-10-14T12:09Z'},
    {...ba,gateOut:'5',from:'LHR'},{...ba,gateOut:'6',operator:'XX'},
    {...ba,gateOut:'7',estimatedOut:'2026-10-14T12:00Z'}
  ]};
  const rows=AUS.flightBoard.departures(data);
  assert.deepEqual(rows.map(r=>[r.gate,r.type,r.livery,r.flight.ident,r.at]),[['2','b772','ba','BA186',Date.parse(ba.estimatedOut)]]);
  assert.deepEqual(assignments(data),[]);
});

test('conflicting carriers never send a Southwest flight to an American model',()=>{
  const conflicting={...arrival,ident:'SWA123',operator:'AA'};
  assert.deepEqual(assignments(board([conflicting])),[]);
  const outbound={...conflicting,gateOut:'6',from:'AUS',to:'DFW',scheduledOut:'2026-10-14T12:30Z'};
  assert.deepEqual(AUS.flightBoard.departures({...board([]),scheduledDepartures:[outbound]}),[]);
  const [matched]=assignments(board([{...arrival,ident:'SWA123',operator:'WN'}]));
  assert.equal(matched.livery,'southwest');
});

test('commercial snapshot excludes private callsigns, GA and unsupported operators before search',async t=>{
  const data=board([arrival,{...arrival,operation:'General_Aviation',ident:'WN321'},
    {...arrival,operator:'LXJ',ident:'LXJ100',type:'E55P'},
    {...arrival,operator:null,ident:'N123AB'},{...arrival,operator:'WN',ident:'WN200',type:'C208'}]);
  t.mock.method(globalThis,'fetch',async()=>Response.json(data));
  const snapshot=await AUS.flightBoard.read();
  assert.deepEqual(snapshot.flights.map(f=>f.ident),['WN123']);
  assert.equal(snapshot.rows.length,1);
});
test('regional operators keep their identities and the A321neo uses United paint',()=>{
  for(const [operator,type,expected,livery] of [['UA','A21N','a21n','united'],['OO','E75L','e175','skywest'],['OH','CRJ9','crj9','american'],['MQ','E170','e170','american']]){
    const [row]=assignments(board([{...arrival,operator,ident:operator+'123',type}]));
    assert.deepEqual([row.type,row.livery,row.flight.ident],[expected,livery,operator+'123']);
    assert.ok(FLEET[row.type].liveries[row.livery]);
  }
});
test('every type Frontier, Allegiant, Copa and United fly here wears their paint, including the A321neo',()=>{
  for(const [id,types] of Object.entries({frontier:['a320','a321','a21n'],allegiant:['a319','a320','b38m'],
    copa:['b737','b738','b38m','b39m'],united:['a319','a320','a21n','b738','b739','b38m','b39m']})) {
    for(const type of types) assert.ok(FLEET[type].liveries[id]?.fin,type+' '+id);
  }
  const [row]=assignments(board([{...arrival,operator:'F9',ident:'F9123',type:'A21N'}]));
  assert.deepEqual([row.type,row.livery],['a21n','frontier']);
  // The dorsal fin is blue on United's Airbuses and white on its 737s.
  assert.notEqual(FLEET.a320.liveries.united.dorsal,FLEET.b39m.liveries.united.dorsal);
  assert.equal(FLEET.b738.liveries.united.dorsal,FLEET.b39m.liveries.united.dorsal);
});
test('Viva flight numbers select the new paint on each Airbus variant',()=>{
  for (const [type,id] of [['A320','a320'],['A20N','a320'],['A321','a321'],['A21N','a21n']]) {
    const [row]=assignments(board([{...arrival,operator:'VB',ident:'VIV123',type,registration:'XA-VDJ'}]));
    assert.deepEqual([row?.type,row?.livery],[id,'viva']);
    const spec=FLEET[id], paint=spec.liveries.viva;
    assert.equal(paint.cowl,carriers.viva.color);
    assert.equal(paint.winglet,paint.cowl);
    const sides=new Set();
    paint.body({spec,L:spec.length,tail:d=>spec.length-d,across:(side,s,d)=>s-side*d,
      region(side,points,color){
        if(color===paint.cowl) sides.add(side);
        assert.ok(points.every(([s,y])=>s>0 && s<spec.length && Number.isFinite(y)));
      }
    });
    assert.deepEqual(sides,new Set([-1,1]));
  }
});

test('the board preserves aircraft-specific paint for Alaska, JetBlue, WestJet, Cayman and Air Canada',()=>{
  const typesByAirline={
    alaska:['B738','B739','B38M','B39M','E175'],jetblue:['A223','A320','A321','A21N'],
    westjet:['B737','B738','B38M'],cayman:['B38M'],aircanada:['A319','A320','A321','A223','B38M']
  };
  for(const [id,types] of Object.entries(typesByAirline)){
    const operator=carriers[id].iata;
    for(const type of types){
      const [row]=assignments(board([{...arrival,operator,ident:operator+'123',type}]));
      assert.deepEqual([row.type,row.livery],[type.toLowerCase(),id],operator+' '+type);
      const paint=FLEET[row.type].liveries[id];
      assert.ok(paint.body && paint.fin);
    }
  }
  const blue=type=>FLEET[type].liveries.jetblue;
  assert.notEqual(blue('a223').fin,blue('a321').fin);
  assert.equal(blue('a321').base,blue('a21n').base);
  assert.notEqual(blue('a320').base,blue('a321').base);
});
test('departures need a free stand, tail and imminent estimate and never override a recorded occupant',()=>{
  const out={from:'AUS',to:'DAL',type:'B738',operator:'WN',ident:'WN455',registration:'N455',status:'Scheduled',gateOut:'14',
    scheduledOut:'2026-10-14T12:20Z',estimatedOut:'2026-10-14T12:21Z'};
  const infer=patch=>AUS.flightBoard.scene({...board([arrival]),scheduledDepartures:[{...out,...patch}]}).rows.filter(r=>r.flight.inferred);
  assert.equal(infer({}).length,1);
  for(const patch of [{estimatedOut:null},{estimatedOut:'2026-10-14T12:30Z'},{registration:null},{registration:'N123'},
    {gateOut:'6'},{cancelled:true},{actualOut:'2026-10-14T12:08Z'},{status:'En Route'}]){
    assert.deepEqual(infer(patch),[]);
  }
});
test('only recorded events survive across nearby boards, and gate-out clears a prior arrival',async()=>{
  const {reconcile}=await import('../airport/commercial.js').then(m=>m.default);
  const prior=board([arrival]), next={...board([]),fetched:'2026-10-14T12:20Z'};
  assert.equal(assignments(reconcile(next,prior)).length,1);
  assert.deepEqual(assignments(reconcile({...next,departures:[{ident:'WN201',gateOut:'6',actualOut:'2026-10-14T12:16Z'}]},prior)),[]);
  assert.deepEqual(reconcile({...next,fetched:'2026-10-15T12:20Z'},prior).arrivals,[]);
});
test('taxi routes start on the ground with unique flights, safe spacing and no premature gate occupancy',async()=>{
  await import('../airport/operations.js');
  const arrivals=['8','25'].map((gateIn,i)=>({...arrival,gateIn,ident:'WN1'+i,registration:'N1'+i,status:'Landed / Taxiing',actualIn:null}));
  const scheduledDepartures=['32','26','17','36'].map((gateOut,i)=>({gateOut,from:'AUS',to:'DAL',type:'B738',operator:'WN',ident:'WN2'+i,registration:'N2'+i,status:'Taxiing / Left Gate',actualOut:'2026-10-14T12:0'+i+'Z'}));
  const {rows,taxi}=AUS.flightBoard.scene({...board(arrivals),scheduledDepartures});
  assert.equal(rows.length,0);
  assert.equal(taxi.length,6);
  const route=AUS.trafficRoute(AUS.field),ops=AUS.operations(route);
  const active=AUS.flightBoard.movements(taxi,route,ops);
  assert.equal(active.length,6);
  for(const [i,m] of active.entries()){
    const d=m.arrival||m.departure;
    assert.equal(d.path.sample(d.t).height,0);
    assert.ok(ops.available(d.path,d.t,active.slice(0,i)));
  }
});

test('Gates 2 and 4 keep separate tunnels and cabs when vacant or docked', () => {
  const [copa]=assignments(board([{...arrival,gateIn:'4',type:'B737',operator:'CM',ident:'CM715'}]));
  assert.equal(copa.stand,8);
  for(const two of [null,...AUS.gateOptions.filter(r=>r.gate==='2')]){
    for(const four of [null,copa,{gate:'4',type:'a321',livery:'american'}]){
      const {gates,park}=AUS.computePark(FLEET,Aircraft,[two,four].filter(Boolean));
      const plan=AUS.pieces.bridges.plan(gates);
      for(const [gate,other] of [['2','4'],['4','2']]){
        const b=plan.find(v=>v.ref===gate),neighbor=plan.find(v=>v.ref===other);
        const own=park.find(p=>p.gate===gate),adjacent=park.find(p=>p.gate===other);
        assert.deepEqual(b.warnings,[]);
        assert.equal(b.docked,!!own);
        if(own) assert.deepEqual(b.ac.nose,own.nose);
        // Sample the whole telescoping tunnel. Allow for the canopy at
        // the cab end, and for the neighboring fuselage along its axis.
        for(let i=0;i<=40;i++){
          const point=b.R.map((v,k)=>v+(b.C[k]-v)*i/40);
          assert.ok(AUS.util.segDist(point,neighbor.R,neighbor.C)>7);
          if(adjacent){
            const tail=adjacent.nose.map((v,k)=>v-adjacent.dir[k]*adjacent.length);
            assert.ok(AUS.util.segDist(point,adjacent.nose,tail)>8);
          }
        }
      }
    }
  }
});

test('Gate 4 taxi, parking and pushback share the southeast painted line',async()=>{
  await import('../airport/operations.js');
  const runway=AUS.trafficRoute(AUS.field),ops=AUS.operations(runway);
  for(const type of ['b737','b738','b38m','a320','a21n','e175','crj9']){
    const {park:[p],gates}=AUS.computePark(FLEET,Aircraft,[{gate:'4',type}]);
    const departure=AUS.departures.route(p,runway),arrival=ops.arrival(p);
    assert.ok(departure && arrival,type);
    const [start,end]=AUS.data.stands[8].p;
    assert.ok(AUS.util.segDist(end,p.nose,departure.crossing)<0.1);
    assert.ok(AUS.util.dist(departure.crossing,start)<4);
    const dock=arrival.sample(arrival.duration);
    assert.ok(Math.hypot(dock.x-p.pos[0],dock.z-p.pos[2])<0.01);
    assert.ok(Math.cos(dock.yaw-p.rotY)>0.999);
    assert.deepEqual(AUS.pieces.bridges.plan(gates).find(b=>b.ref==='4').warnings,[]);
  }
});

test('east apron pushbacks, taxi turns and arrivals clear the service wall, screens and floodlights',async()=>{
  await import('../airport/operations.js');
  const extra=AUS.computePark(FLEET,Aircraft,['9','11'].map(gate=>({gate,type:'a321'}))).park;
  const walls=[AUS.serviceWall,AUS.northBlast,AUS.cornerBlast].flatMap(line=>line.slice(1).map((b,i)=>[line[i],b]));
  for(const north of [false,true]) {
    const runway=AUS.trafficRoute(AUS.field,north), ops=AUS.operations(runway);
    for(const p of [...options,...extra].filter(p=>+p.gate<=11)) {
      const s=p.spec, points=[[s.origin,0],[s.origin-s.length,0]];
      // Include both edges of the swept wings and horizontal stabilizers.
      // The outermost point can be well aft of the center of the aircraft.
      for(const {s:station,c,z} of [...s.wing.stations,...s.stabilizer])
        for(const edge of [station,station+c]) points.push([s.origin-edge,z],[s.origin-edge,-z]);
      const out=AUS.departures.route(p,runway), back=ops.arrival(p);
      for(const [path,start,end] of [[out,0,out.events.taxi+65],[back,back.events.dock-90,back.events.dock]]) {
        for(let t=start;t<=end;t+=0.25) {
          const q=path.sample(t), c=Math.cos(q.yaw), n=-Math.sin(q.yaw);
          const nearby=AUS.apronMasts.filter(([x,z])=>Math.abs(q.x-x)<50 && Math.abs(q.z-z)<50);
          for(const [u,v] of points) {
            const at=[q.x+u*c-v*n,q.z+u*n+v*c];
            const hit=walls.some(([a,b])=>AUS.util.segDist(at,a,b)<3)
              || nearby.some(([x,z])=>Math.hypot(at[0]-x,at[1]-z)<3);
            if(hit) assert.fail('Gate '+p.gate+' '+p.type+' '+q.phase+' at '+t.toFixed(2)+' s, position '+at);
          }
        }
      }
    }
  }
});

test('SkyWest itineraries use dated AUS routes, the scheduled airline and aircraft-specific paint',()=>{
  const actualIn='2026-12-24T18:12Z';
  const row={...arrival,operator:'OO',ident:'OO3876',actualIn,from:'DEN',type:'E75L',registration:''};
  const match=overrides=>assignments({airport:'AUS',fetched:'2026-12-24T18:20Z',arrivals:[{...row,...overrides}]})[0];
  for(const [digits,from,registration,livery,service] of [
    ['3876','DEN','N326SY','delta','DL3876'],['3831','PHX','N250SY','delta','DL3831'],
    ['3960','BNA','N604CZ','delta','DL3960'],['5803','SFO','N85369','united','UA5803'],
    ['6186','LAX','N514SY','american','AA6186'],['3489','SAN','N185SY','alaska','AS3489']
  ]){
    const r=match({ident:'OO'+digits,from,registration});
    assert.equal(r.livery,livery);
    assert.equal(r.flight.partner.number,service);
    assert.equal(r.flight.ident,'OO'+digits);
    assert.equal(r.flight.partner.callsign,'SKW'+digits);
    assert.equal(r.flight.partner.reason,'Schedule and aircraft match');
    assert.ok(FLEET[r.type].liveries[r.livery].fin);
  }
  assert.equal(match({from:'JFK'}).livery,'skywest');
  assert.equal(match({registration:'N514SY'}).livery,'skywest');
  assert.equal(match({partnerNumber:'UA3876'}).livery,'skywest');
  assert.equal(match({ident:'OO1234',registration:'N514SY'}).flight.partner.number,undefined);
  assert.equal(match({ident:'OO1234',registration:'N514SY'}).livery,'american');
  assert.equal(match({ident:'UA5555'}).flight.partner.name,'United Express');
  assert.equal(match({ident:'OO5555',partnerNumber:'AA5555'}).flight.partner.name,'American Eagle');
  assert.equal(match({ident:'OO5555',partnerNumber:'AA1234'}).livery,'skywest');
  assert.equal(match({operator:'AA'}),undefined);
  assert.equal(match({ident:'OO4985',from:'DFW',type:'CRJ7'}).livery,'american');
  assert.equal(match({ident:'OO4985',from:'DFW',type:'E75L'}).livery,'skywest');
});

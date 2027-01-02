import test from 'node:test';
import assert from 'node:assert/strict';
import {displayDepartures,displayArrivals} from './webfids.mjs';
globalThis.window = { AUS: {} };
globalThis.FLEET = window.FLEET = new Proxy({}, { get: (all, key) => all[key] ??= { liveries: {}, wing: {} } });
window.AUS_PASSENGER_AIRLINES = Object.fromEntries([['southwest','Southwest Airlines','WN','SWA'],['delta','Delta Air Lines','DL','DAL'],['ba','British Airways','BA','BAW'],
  ['allegiant','Allegiant Air','G4','AAY'],['klm','KLM Royal Dutch Airlines','KL','KLM'],['aircanada','Air Canada','AC','ACA']].map(([id, name, iata, icao]) => [id, { name, iata, icao, color: '#000' }]));
await import('../airport/route-data.js');
await import('../airport/live.js');
await import('../airport/ui.js');
await import('../airport/flights.js');
await import('../airport/finder.js');
const { AUS } = window, { flightName } = AUS.live;

test('availability stays separate from row count for flight search and the homepage', async t => {
  const updated = {arrivals:null, departures:123};
  t.mock.method(AUS.live, 'watchBoard', send => send({updated, arrivals:[], departures:[]}));
  let panel, home;
  AUS.live.watchFlights(data => { panel = data; });
  await AUS.live.flightsHere(data => { home = data; });
  assert.deepEqual(panel.updated,updated);
  assert.deepEqual(home.updated,updated);
  assert.deepEqual(panel.flights,[]);
});

test('a new gate and delayed estimate keep the same departure across midnight', t => {
  const now = Date.parse('2026-12-30T05:10:00Z');
  const row = {ident:'WN123', to:'DEN', gateOut:'5', scheduledOut:'2026-12-30T05:30:00Z'};
  const later = {...row, scheduledOut:'2026-12-31T05:30:00Z'};
  let send, flights;
  t.mock.method(AUS.live, 'watchBoard', cb => { send = cb; });
  AUS.live.watchFlights(data => { flights = data.flights; });
  const update = leg => send({asOf:now, departures:displayDepartures([leg,later],now)});
  update(row);
  const first = flights[0];
  update({...row,gateOut:'12',estimatedOut:'2026-12-30T06:25:00Z'});
  assert.equal(first.key, flights[0].key);
  assert.notEqual(first.key, flights[1].key);
  assert.notEqual(first.at, flights[0].at);
  assert.equal(flights[0].scheduledAt,first.at);
  assert.equal(AUS.walkGate(flights[0]),'12');
});

test('board windows use the revised time across midnight and keep search independent',()=>{
  const now=Date.parse('2027-01-02T05:40:00Z'), minute=60000;
  const leg=(city,mins,status='Scheduled')=>({city,arrival:false,at:now+mins*minute,status});
  const rows=[leg('Dallas',-61,'Departed'),leg('Denver',-55,'Departed'),leg('Houston',-3,'Canceled'),
    {...leg('Seattle',35,'Estimated'),scheduledAt:now-20*minute},leg('Austin',170),leg('Boston',240),
    {...leg('Miami',90),arrival:true}];
  const cities=period=>AUS.boardWindow(rows,false,period,now).map(r=>r.city);
  assert.deepEqual(cities('next'),['Seattle','Austin']);
  assert.deepEqual(cities('all'),['Austin','Boston','Seattle']);
  assert.deepEqual(cities('recent'),['Houston','Denver']);
  assert.equal(AUS.findFlights(rows.map((r,i)=>({...flight('SWA'+i,r.city,'',r.arrival,'1',r.at)})),'Boston').length,1);
});

test('observer can request one hour of actual arrivals and departures with public fields only',()=>{
  const now=Date.parse('2027-01-02T06:15:00Z');
  const leg=mins=>({ident:'WN123',registration:'PRIVATE',from:'DAL',to:'DEN',gateOut:'1',gateIn:'2',
    scheduledOut:'2027-01-02T04:00:00Z',scheduledIn:'2027-01-02T04:00:00Z',
    actualIn:new Date(now-mins*60000).toISOString(),actualOut:new Date(now-mins*60000).toISOString()});
  const rows=[leg(48),leg(61)];
  assert.deepEqual(displayDepartures(rows,now),[]);
  for(const [fn,status] of [[displayDepartures,'Departed'],[displayArrivals,'Arrived']]){
    const shown=fn(rows,now,60);
    assert.equal(shown.length,1);
    assert.equal(shown[0].status,status);
    assert.equal(shown[0].at,now-48*60000);
    assert.doesNotMatch(JSON.stringify(shown),/PRIVATE/);
  }
});

test('walking requires an assigned terminal gate on an active flight', () => {
  for (const gate of ['',undefined,'0','38','C','TBD']) assert.equal(AUS.walkGate({gate}),null);
  for (const status of ['Canceled','Cancelled','Diverted']) assert.equal(AUS.walkGate({gate:'5',status}),null);
  assert.equal(AUS.walkGate({gate:'13',status:'Boarding'}),'13');
});

test('flights carry the name on the ticket', () => {
  for (const [number, name, ticket] of [['SWA208','Southwest 208','WN208'],['DAL2749','Delta 2749','DL2749'],['DL 0087','Delta 87','DL87'],['BAW191','British Airways 191','BA191'],
    ['AAY433','Allegiant 433','G4433'],['KLM667','KLM 667','KL667'],['ACA1055','Air Canada 1055','AC1055'],['SKW3669','SkyWest 3669','OO3669'],['N512QS','N512QS','N512QS']]) {
    const f = flightName(number);
    assert.equal(f.name, name);
    assert.equal(f.number, ticket);
  }
});

test('a ticket number leads to the code its aircraft reports', () => {
  for (const [ticket, ident] of [['WN353','SWA353'],['DL 0087','DAL87'],['SWA353','SWA353'],['OO3669','OO3669']]) assert.equal(flightName(ticket).ident, ident);
});

const flight = (ident, city, code, arrival, gate, at) => ({ ...flightName(ident), key: ident + arrival, ident, city, code, arrival, gate, at });
const flights = [flight('SWA208','Houston','HOU',false,'14',5), flight('SWA2080','Denver','DEN',true,'18',1), flight('DAL1170','Atlanta','ATL',false,'10',3),
  flight('SWA344','Denver','DEN',true,'18',2), flight('BAW191','London','LHR',true,'2',4), flight('AAY14','','',true,'36',6)];
const find = q => AUS.findFlights(flights, q).map(f => f.name);

test('a flight is found by the ways people write it', () => {
  for (const q of ['Southwest 208','southwest 208','WN208','wn 208','SWA208','swa 0208','flight southwest 208']) assert.equal(find(q)[0], 'Southwest 208', q);
  for (const q of ['Delta 1170','DL1170','1170','atlanta','ATL','to Atlanta','delta to atlanta']) assert.deepEqual(find(q), ['Delta 1170'], q);
  assert.deepEqual(find('british airways'), ['British Airways 191']);
});
test('cities, directions and gates narrow the list', () => {
  assert.deepEqual(find('denver'), ['Southwest 2080','Southwest 344']);
  assert.deepEqual(find('from denver'), ['Southwest 2080','Southwest 344']);
  assert.deepEqual(find('to denver'), []);
  assert.deepEqual(find('gate 14'), ['Southwest 208']);   // never Allegiant 14
  assert.deepEqual(find('14'), ['Allegiant 14']);
  assert.deepEqual(find('208'), ['Southwest 208','Southwest 2080']);   // the whole number first
  assert.deepEqual(find('zzqq'), []);
  assert.deepEqual(find(''), []);
});

// A small stand-in for the browser's history, where Back reports the entry it arrives at.
function browser() {
  const stack = [{ before: true }, null];
  let at = 1, heard;
  globalThis.history = { get state() { return stack[at]; }, pushState(state) { stack.splice(++at, Infinity, state); }, back() { at--; if (at > 0) heard({ state: stack[at] }); } };
  globalThis.addEventListener = (_, listener) => { heard = listener; };
  return { get gone() { return at < 1; }, get steps() { return at - 1; } };
}
test('Back closes one layer at a time and then leaves', () => {
  const tab = browser(), open = [], layers = AUS.layers(() => open.map(() => () => open.pop()));
  for (const name of ['list','card','cockpit']) { open.push(name); layers.opened(); }
  assert.equal(tab.steps, 3);
  history.back(); assert.deepEqual(open, ['list','card']);
  history.back(); assert.deepEqual(open, ['list']);
  history.back(); assert.deepEqual(open, []);
  assert.equal(tab.gone, false);
  history.back(); assert.equal(tab.gone, true);
});
test('Back skips what was already closed on the page', () => {
  const tab = browser(), open = [], layers = AUS.layers(() => open.map(() => () => open.pop()));
  open.push('card'); layers.opened(); open.push('cockpit'); layers.opened();
  open.pop();                                     // the cockpit's own button
  history.back(); assert.deepEqual(open, []);     // so one press closes the card
  open.push('card'); layers.opened(); open.pop();
  history.back(); assert.equal(tab.gone, true);   // and one press leaves
});
test('someone sent straight to a flight goes straight back', async () => {
  const tab = browser(), open = [], layers = AUS.layers(() => open.map(() => () => open.pop()));
  await layers.direct(async () => { open.push('card'); layers.opened(); });
  assert.equal(tab.steps, 0);
  history.back(); assert.equal(tab.gone, true);
});

test('inside, a search finds a gate, the nearest shop of a kind and baggage claim', () => {
  const spots = [{ name: 'Starbucks', kind: 'coffee', away: 200 }, { name: "Jo's Coffee", kind: 'coffee', away: 40 }, { name: 'BookPeople', kind: 'books', away: 10 }, { name: 'Caffé Medici', kind: 'coffee', away: 300 }];
  const find = q => AUS.findInside(q, spots, ['4', '14']), names = q => Array.from(find(q).spots, p => p.name);
  assert.deepEqual(names('coffee'), ["Jo's Coffee", 'Starbucks', 'Caffé Medici']);
  assert.deepEqual(names('caffe med'), ['Caffé Medici']);
  assert.deepEqual(names('shop'), ['BookPeople']);
  assert.equal(find('Gate 14').gate, '14');
  assert.equal(find('04').gate, '4');
  assert.equal(find('99').gate, null);
  assert.deepEqual(find('bagg').arrivals.map(a => a[2]), ['baggage']);
  assert.deepEqual(find('passport').arrivals.map(a => a[2]), ['international']);
  assert.deepEqual(find('pickup').arrivals.map(a => a[2]), ['pickup']);
  assert.equal(find('book').arrivals.length, 0);
  assert.deepEqual(names('  '), []);
});

test('the same board assignment follows the departure only through pushback', () => {
  const f = { gate: '24', arrival: false };
  const place = (phase, extra = {}) => AUS.flightPlace(f, { motion: { pose: { phase, height: 0, ...extra } } });
  assert.equal(AUS.flightPlace(f, null).walk, '24');
  assert.equal(AUS.flightPlace({ ...f, status: 'Departed' }, null), null);
  assert.equal(AUS.flightPlace({ gate: '' }, null), null);
  assert.equal(place('At Gate 24').walk, '24');
  assert.deepEqual(place('Pushback'), { kind: 'gate', label: 'Departing gate', ref: '24' });
  assert.deepEqual(place('Taxiing', { taxiway: 'G' }), { kind: 'taxiway', label: 'Taxiway', ref: 'G' });
  assert.equal(place('Taxiing to 18R'), null);
  for (const phase of ['Lining up', 'Takeoff roll', 'Rotating', 'Ground roll'])
    assert.deepEqual(place(phase, { runway: '18R' }), { kind: 'runway', label: 'Runway', ref: '18R' });
  assert.equal(place('Takeoff roll'), null);
  assert.equal(place('Climbing', { height: 1, runway: '18R' }), null);
  assert.equal(AUS.flightPlace(f, {gate: '24', motion: {pose: {phase: 'Airborne', height: 200}}}), null);
  assert.equal(f.gate, '24');
});

test('an arrival shows its runway on rollout, then its assigned gate when taxiing in', () => {
  const f = { arrival: true, gate: '8' };
  const place = (phase, extra = {}) => AUS.flightPlace(f, { motion: { pose: { phase, ...extra } } });
  assert.equal(place('Final approach', { height: 30 }), null);
  assert.equal(place('Landing roll · 36L').ref, '36L');
  assert.deepEqual(place('Taxiing', { taxiway: 'C1' }), { kind: 'gate', label: 'Arriving at gate', ref: '8', walk: '8' });
  f.gate = '';
  assert.equal(place('Taxiing', { taxiway: 'C1' }).ref, 'C1');
  assert.equal(place('Taxiing'), null);
});

test('Moving retains a row without its model for at most 20 seconds, and drops gate arrivals',()=>{
  const recent=new Map(),it={flight:{ident:'AAL3105',row:{trackId:'a',interpolated:true}}};
  const describe=plane=>({name:'American 3105',number:'AA3105',city:'Miami',plane});
  const list=(time,items,moving)=>AUS.movingRows(recent,items,moving,describe,time);
  const [first]=list(0,[it],[it]);
  const [gap]=list(16000,[],[]);
  assert.equal(gap.key,first.key);
  assert.equal(gap.city,'Miami');
  assert.ok(gap.gap && !gap.plane);
  assert.equal(list(17000,[it],[it]).length,1);
  assert.equal(list(37000,[],[]).length,0);
  list(38000,[it],[it]);
  it.gate='12';
  assert.equal(list(39000,[it],[]).length,0);
});

test('ground callouts start at 150 feet of pushback and survive a short stop',()=>{
  const p={x:2,z:0,height:0,phase:'Stopped on ground',speed:0};
  const it={motion:{pose:p},flight:{row:{}}};
  const show=t=>AUS.taxiCallout(it,[{p:[0,0]}],t);
  assert.equal(show(0),false);
  Object.assign(p,{x:47.71,phase:'Pushback',speed:1});
  assert.equal(show(1000),false);
  p.x=47.72;
  assert.equal(show(2000),true);
  Object.assign(p,{x:120,phase:'Taxiing',speed:4});
  assert.equal(show(3000),true);
  Object.assign(p,{phase:'Position held',speed:0});
  assert.equal(show(16000),true);
  assert.equal(show(24000),false);
  it.gate='12';
  assert.equal(show(25000),false);
});

test('arrival callouts disappear within 150 feet of the assigned stand',()=>{
  const pose={x:90,z:0,height:0,phase:'Taxiing',speed:3};
  const it={motion:{pose},flight:{direction:'arrival',row:{boardGate:'12'}}};
  const show=()=>AUS.taxiCallout(it,[{ref:12,p:[0,0]},{ref:14,p:[50,0]}],1000);
  assert.equal(show(),true);
  pose.x=45.72;
  assert.equal(show(),true);
  pose.x=45.71;
  assert.equal(show(),false);
});

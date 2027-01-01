// Local WebFIDS adapter, based on verde88/aus-live (poc/aus-gates).
// No WebFIDS endpoint, XML, registrations or raw tracks in the public build.
import {randomUUID} from 'node:crypto';
import {boardEvents,boardLegs,attachLegs} from '../worker/webfids.mjs';
import {feeds} from '../worker/feeds.mjs';
import {service,reconcileGates,attachGates} from '../worker/gates.mjs';

const minute=60000;
export {parseBoard} from '../worker/webfids.mjs';
const tail=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');

// Read one service from the local board without exposing registrations.
export function pinnedSchedule(board,ident,now){
  const match=/^([A-Z]{3}|[A-Z0-9]{2})\d{1,4}[A-Z]?$/.exec(ident);
  const key=match && service({ident,operator:match[1]});
  const age=now-Date.parse(board?.fetched);
  if(!key || !(age>=0 && age<2*minute)) return;
  const legs=[];
  for(const arrival of [true,false]){
    for(const f of (arrival?board.arrivals:board.departures)||[]){
      if(service(f)!==key) continue;
      const city=arrival?f.from:f.to, gate=arrival?f.gateIn:f.gateOut;
      const actual=arrival?f.actualIn:f.actualOut, estimated=arrival?f.estimatedIn:f.estimatedOut;
      const at=Date.parse(actual||estimated||(arrival?f.scheduledIn:f.scheduledOut));
      if(!Number.isFinite(at) || !/^[A-Z]{3}$/.test(city) || city==='AUS') continue;
      const status=f.cancelled?'Canceled':f.diverted?'Diverted':actual?(arrival?'Arrived':'Departed'):
        estimated?'Est.':/delayed/i.test(f.status)?'Delayed':/on time/i.test(f.status)?'On time':'Sched.';
      legs.push({arrival,city,gate:/^\d{1,2}[A-Z]?$/.test(gate)?gate:'',at,status});
    }
  }
  return {ident:key,legs:legs.sort((a,b)=>a.at-b.at)};
}

export function session(){
  const ids=new Map(), state=new Map();
  const kv={get:k=>state.get(k),put:(k,v)=>state.set(k,v)};
  function id(key,now){
    if(!ids.has(key)) ids.set(key,{value:randomUUID()});
    ids.get(key).at=now;
    return ids.get(key).value;
  }
  return function combine(board,raw,now,source='WebFIDS'){
    for(const [k,v] of ids) if(now-v.at>120*minute) ids.delete(k);
    const data=raw?feeds.traffic.parse(JSON.stringify(raw),now):{aircraft:[],asOf:now,source:'Board'};
    const events=boardEvents(board,now,reg=>id(reg,now));
    const veto=[];
    for(const a of raw?.ac||[]){
      if(!a || !Number.isFinite(a.seen_pos) || a.seen_pos<0 || a.seen_pos>30 ||
        !Number.isFinite(a.lat)||!Number.isFinite(a.lon)) continue;
      const at=raw.now-a.seen_pos*1000;
      if(now-at>30000) continue;
      const reg=tail(a.r), trackId=reg?id(reg,now):a.hex?id('hex:'+a.hex,now):undefined;
      const row=data.aircraft.find(r=>r.ident===a.flight?.trim().toUpperCase()&&r.lat===a.lat&&r.lon===a.lon);
      if(row) row.trackId=trackId;
      else if(reg) veto.push({trackId,ident:'',at,alt:a.alt_baro,knots:a.gs});
    }
    const active=reconcileGates(events,[...data.aircraft,...veto],kv)
      .filter(e=>!veto.some(r=>r.trackId===e.trackId));
    const result=attachGates(data,active,source);
    if(board) attachLegs(result.aircraft,boardLegs(board,now,reg=>id(reg,now)));
    return result;
  };
}

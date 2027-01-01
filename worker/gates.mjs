import commercial from '../airport/commercial.js';

const codes=new Map('WN:SWA DL:DAL AA:AAL UA:UAL AS:ASA F9:FFT BA:BAW B6:JBU G4:AAY AC:ACA AM:AMX LH:DLH KL:KLM CM:CMP VB:VIV PD:POE SY:SCX WS:WJA KX:CAY OO:SKW OH:JIA MQ:ENY YX:RPA 9E:EDV YV:ASH QX:QXE PT:PDT'.split(' ').map(pair=>pair.split(':')));
const icao=code=>codes.get(code)||code;

const minute=60000;
const gateOf=g=>String(g||'').trim().replace(/^0+/,'');
const tailOf=f=>String(f.registration||'').toUpperCase().replace(/[^A-Z0-9]/g,'');
const validGate=g=>/^(?:[1-9]|[12]\d|3[0-7])$/.test(g);
export function service(f){
  const m=/^([A-Z]{3}|[A-Z0-9]{2})(\d{1,4}[A-Z]?)$/.exec(f.ident);
  if(m && commercial.passenger(f) && icao(m[1])===icao(f.operator))
    return icao(m[1])+m[2].replace(/^0+(?=\d)/,'');
}

// The board sometimes groups MAX and neo aircraft under the older type.
// Only refine a board row when the operator and airframe confirm the variant.
const variants={B739:'B39M',B738:'B38M',A320:'A20N',A321:'A21N'};
export function boardType(f){
  const variant=variants[f.type];
  return variant && commercial.specialPaint(service(f)?.slice(0,3),variant,tailOf(f)) ? variant : f.type;
}

// Adapted from verde88's poc/aus-gates. A schedule can describe the next
// leg, but only an actual arrival can establish occupancy. Keep tails here.
export function gateEvents(cache,now=Date.now(),maxAge=45*minute){
  const board=cache?.data, fetched=Date.parse(board?.fetched);
  if(cache?.status!==200 || board?.airport!=='AUS' || !Number.isFinite(fetched) ||
      fetched>now || now-fetched>maxAge) return [];
  const events=[];
  for(const arrival of [true,false]){
    for(const f of (arrival?board.arrivals:board.departures)||[]){
      if(f.cancelled || (arrival && f.diverted) || !['KAUS','AUS'].includes(arrival?f.to:f.from)) continue;
      const at=Date.parse(arrival?f.actualIn:f.actualOut);
      if(!Number.isFinite(at)||at>fetched||now-at>maxAge) continue;
      events.push({arrival,at,gate:gateOf(arrival?f.gateIn:f.gateOut),tail:tailOf(f),f});
    }
  }
  const active=new Map(),ambiguous=new Set();
  for(const e of events.sort((a,b)=>a.at-b.at||Number(b.arrival)-Number(a.arrival))){
    const {arrival,gate,tail,at}=e, prev=active.get(gate);
    if(tail) for(const [g,old] of active) if(old.tail===tail){
      if(g!==gate && old.at===at) ambiguous.add(tail);
      active.delete(g);
    }
    if(!arrival){
      if(!tail || !prev?.tail || prev.tail===tail) active.delete(gate);
    }else if(prev?.at===at && (!tail || tail!==prev.tail)){
      active.set(gate,{at}); // simultaneous conflicting reports
    }else active.set(gate,e);
  }
  const result=[];
  for(const {gate,tail,at,f} of active.values()){
    if(!f || !validGate(gate) || ambiguous.has(tail)) continue;
    const ident=service(f);
    if(!ident || !/^[A-Z0-9]{2,5}$/.test(f.type)) continue;
    const event={ident,type:boardType(f),at,gate};
    const special=commercial.specialPaint(ident.slice(0,3),event.type,tail);
    if(special) event.special=special;
    if(tail && /^[A-Z]{3}$/.test(f.from)){
      const origins=new Set(events.filter(e=>e.arrival && e.at===at && e.tail===tail &&
        e.gate===gate && service(e.f)===ident && e.f.type===f.type).map(e=>e.f.from));
      if(origins.size===1) event.from=f.from;
      else event.boardOptions=[...origins].filter(c=>/^[A-Z]{3}$/.test(c) && c!=='AUS').map(c=>c+'-AUS');
      const next=(board.scheduledDepartures||[]).filter(d=>
        tailOf(d)===tail && gateOf(d.gateOut)===gate && !d.cancelled && !d.diverted &&
        !d.actualOut && ['AUS','KAUS'].includes(d.from) && d.type===f.type &&
        Date.parse(d.estimatedOut||d.scheduledOut)>at && !/cancel|departed|divert/i.test(d.status));
      // WebFIDS publishes a row for every stop of a through flight.
      // Retain the shared flight number, but never pick a city by row order.
      if(next.length && service(next[0]) && next.every(d=>service(d)===service(next[0]) &&
          d.scheduledOut===next[0].scheduledOut && d.estimatedOut===next[0].estimatedOut)){
        event.outbound=service(next[0]);
        const cities=[...new Set(next.map(d=>d.to))];
        if(cities.every(c=>/^[A-Z]{3}$/.test(c) && c!=='AUS')){
          if(cities.length===1) event.outboundTo=cities[0];
          else {
            event.outboundCities=cities;
            event.outboundAt=Date.parse(next[0].scheduledOut||next[0].estimatedOut);
          }
        }
      }
    }
    result.push(event);
  }
  return result.filter(e=>!result.some(o=>o!==e && o.ident===e.ident));
}

const keyOf=id=>id.replace(/^([A-Z]{3})0+(?=\d)/,'$1');
// One short ledger per shared board. Never let a missed fix undo observed
// movement. Reuse a track through a callsign change, but never match by type alone.
export function reconcileGates(events,aircraft,kv,{strict=false}={}){
  const ledger=strict?'ausTurnHistory':'turns';
  const previous=kv.get(ledger)||{}, next={}, result=[];
  for(const e of events){
    // A corrected gate should not resurrect an observed departure.
    const key=(e.trackId||e.gate)+'/'+e.at+'/'+e.ident;
    const state={...previous[key]};
    const matches=aircraft.filter(r=>r.trackId && (r.trackId===state.trackId || r.trackId===e.trackId) ||
      [e.ident,e.outbound].includes(keyOf(r.ident)));
    if(strict && matches.some(r=>r.trackId!==e.trackId)){
      next[key]=state;
      continue;
    }
    for(const row of matches){
      if(row.at>=e.at && (row.alt!=='ground' || row.knots>=1)) state.left=true;
      if(row.type===e.type && row.trackId && matches.length===1) state.trackId=row.trackId;
    }
    next[key]=state;
    if(!state.left && matches.length<=1) result.push({...e,trackId:state.trackId||e.trackId});
  }
  if(JSON.stringify(previous)!==JSON.stringify(next)) kv.put(ledger,next);
  return result;
}

export function attachGates(data,events,source='AUS WebFIDS',{turnsOnly=false}={}){
  const stands=[];
  for(const e of events){
    const matches=data.aircraft.filter(r=>keyOf(r.ident)===e.ident || keyOf(r.ident)===e.outbound ||
      (e.trackId && r.trackId===e.trackId));
    for(const row of matches){
      if(row.type!==e.type || row.alt!=='ground' || row.knots>=1 || row.at<e.at) continue;
      if(!turnsOnly){
        row.boardGate=e.gate;
        row.gateSource=source;
      }
      // Preserve a confirmed origin on the active arrival as well as the
      // inferred stand. The same aircraft can already be on its next leg.
      if(!turnsOnly && keyOf(row.ident)===e.ident && e.ident!==e.outbound){
        if(e.from) row.from=e.from;
        if(e.boardOptions) row.boardOptions=e.boardOptions;
      }
      if(e.outbound && e.outbound!==keyOf(row.ident)){
        row.outbound=e.outbound;
        if(e.outboundTo) row.outboundTo=e.outboundTo;
        if(e.outboundCities) Object.assign(row,{outboundCities:e.outboundCities,outboundAt:e.outboundAt});
      } else if(!turnsOnly && e.outboundTo && e.outbound===keyOf(row.ident)){
        row.to=e.outboundTo;
      } else if(!turnsOnly && e.outboundCities && e.outbound===keyOf(row.ident)){
        row.boardOptions=e.outboundCities.map(c=>'AUS-'+c);
      }
    }
    if(!matches.length && (e.from || e.boardOptions?.length) && e.gate!=='13') stands.push({...e,gateSource:source});
  }
  return {...data,stands};
}

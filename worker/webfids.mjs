// Adapted from verde88's AUS gate prototype. Endpoints are configured
// independently of the local HTTP preview. Never forward API credentials.
import {boardType,gateEvents,service,reconcileGates,attachGates} from './gates.mjs';
import commercial from '../airport/commercial.js';
const minute=60000;
// The sole HTTP exception is fixed server-side. Never accept a caller URL.
const aus='http://content.abia.org:8080/webfids/webfids?action=update';
export const ausBoard=Object.freeze([aus+'Arrivals',aus+'Departures']);
const zone=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago',year:'numeric',month:'2-digit',
  day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const wall=t=>Date.parse(zone.format(t).replace(' ','T')+':00Z');
const equipment={'772':'B772','295':'E295','221':'BCS1','223':'BCS3','319':'A319','320':'A320','321':'A321','351':'A35K',
  '32N':'A20N','3N0':'A20N','32Q':'A21N','3N1':'A21N','737':'B737','73G':'B737','738':'B738','739':'B739','789':'B789','7M8':'B38M',
  '7M9':'B39M',CR7:'CRJ7',CR9:'CRJ9',E70:'E70',E75:'E75L'};
const tail=s=>String(s||'').toUpperCase().replace(/[^A-Z0-9]/g,'');

// Austin wall times carry no offset. Resolve midnight relative to the
// scheduled date, rejecting missing or repeated hours at DST changes.
function instant(local){
  const times=[5,6].map(h=>local+h*3600000).filter(t=>Number.isFinite(t)&&wall(t)===local);
  return times.length===1?new Date(times[0]).toISOString():null;
}
export function parseBoard(xml,arrival,onEquipment){
  if(!xml.includes('</data>')||xml.length>4000000) throw Error('Incomplete board');
  const rows=[];
  for(const m of xml.matchAll(/<flight>(.*?)<\/flight>/gs)){
    if(rows.length>=2000 || m[1].length>32000) throw Error('Oversized board');
    const r=Object.fromEntries([...m[1].matchAll(/<(stt|flightNumber|status|gate|bags|REG|CTY|TYP|city)>(.*?)<\/\1>/gs)]
      .map(x=>[x[1],x[2].replace(/&#160;/g,'').trim()]));
    const scheduled=Date.parse(r.stt+'Z'), ident=r.flightNumber?.replace(/\s/g,'')||'';
    if(!Number.isFinite(scheduled)) continue;
    const f={ident,operator:ident.slice(0,2),registration:tail(r.REG),type:Object.hasOwn(equipment,r.TYP)?equipment[r.TYP]:undefined,
      city:r.city,status:r.status,cancelled:/cancel/i.test(r.status),diverted:/divert/i.test(r.status)};
    f.type=boardType(f);
    const match=/^(Arrived|Departed|Now) (1[0-2]|[1-9]):([0-5]\d)([AP])$/.exec(r.status);
    let actual=null,estimated=null;
    if(match && (match[1]==='Now' || arrival===(match[1]==='Arrived'))){
      const tod=((+match[2]%12+(match[4]==='P'?12:0))*60+ +match[3])*minute;
      const updated=instant(Math.round((scheduled-tod)/86400000)*86400000+tod);
      if(match[1]==='Now') estimated=updated;
      else actual=updated;
    }
    rows.push(arrival?{...f,...(/^[1-8]$/.test(r.bags)?{carousel:Number(r.bags)}:{}),from:r.CTY,to:'AUS',actualIn:actual,estimatedIn:estimated,scheduledIn:instant(scheduled),gateIn:r.gate}:
      {...f,from:'AUS',to:r.CTY,actualOut:actual,estimatedOut:estimated,gateOut:r.gate,scheduledOut:instant(scheduled)});
    if(typeof onEquipment==='function')onEquipment(f.type,r.TYP,rows.at(-1));
  }
  if(!rows.length) throw Error('Empty board');
  return rows;
}

// A moving aircraft no longer has an active gate event. Keep a separate
// short-lived index of nearby flights, keyed by anonymous aircraft ID.
// Do not infer the adjacent stop from the ordering of multi-city rows.
export function boardLegs(board,now,token,includeActual=false){
  const legs=[];
  for(const arrival of [true,false]){
    for(const f of (arrival?board.arrivals:board.departures)||[]){
      const ident=service(f), city=arrival?f.from:f.to;
      if(!ident || !f.type || f.cancelled || f.diverted ||
          !/^[A-Z]{3}$/.test(city) || city==='AUS') continue;
      const at=Date.parse(arrival?f.actualIn||f.estimatedIn||f.scheduledIn:
        f.actualOut||f.estimatedOut||f.scheduledOut);
      if(!Number.isFinite(at) || Math.abs(now-at)>62*minute) continue;
      const reg=tail(f.registration);
      const stand=String((arrival?f.gateIn:f.gateOut)||'').replace(/^0+/,'');
      const gate=/^(?:[1-9]|[12]\d|3[0-7])$/.test(stand)?stand:undefined;
      legs.push({ident,type:f.type,arrival,city,gate,at,trackId:reg?token(reg):null,
        ...(includeActual&& (arrival?f.actualIn:f.actualOut)?{actual:true}:{})});
    }
  }
  return legs;
}

const ticket={DAL:'DL',AAL:'AA',ASA:'AS',UAL:'UA'};
const marketedBy={ENY:['AAL'],JIA:['AAL'],PDT:['AAL'],EDV:['DAL'],QXE:['ASA'],
  SKW:Object.keys(ticket),RPA:['AAL','DAL','UAL']};
const equipmentKey=t=>t==='E75S'?'E75L':t;
const legCode=l=>l.arrival?l.city+'-AUS':'AUS-'+l.city;
export function attachLegs(aircraft,legs,advisory=false){
  for(const row of aircraft){
    if(!row.trackId || row.alt>18000 || (row.boardGate && !row.gateSource)) continue;
    const id=row.ident.replace(/^([A-Z]{3})0+(?=\d)/,'$1');
    const alias=commercial.skyWestAlias(id,row.type,row.at);
    const gateRoute=row.boardGate && (row.from || row.to || row.boardOptions);
    if(gateRoute && !id.startsWith('SKW')) continue;
    const candidates=legs.filter(l=>{
      if(Math.abs(row.at-l.at)>60*minute) return false;
      // WebFIDS sometimes lists a Southwest MAX 8 as a 737-800. Accept
      // this substitution only for an exact service and aircraft match.
      const swapped=id.startsWith('SWA') && l.ident===id && l.trackId===row.trackId &&
        ((l.type==='B738' && row.type==='B38M') || (l.type==='B38M' && row.type==='B738'));
      if(!swapped && equipmentKey(l.type)!==equipmentKey(row.type)) return false;
      if(row.alt!=='ground' && (l.arrival?row.climb>=400:row.climb<=-400)) return false;
      if(alias) return (l.ident===id || l.ident===alias.service) && legCode(l)===alias.leg;
      return l.ident===id || (marketedBy[id.slice(0,3)]?.includes(l.ident.slice(0,3)) &&
        l.ident.slice(3)===id.slice(3));
    });
    const matches=candidates.filter(l=>l.trackId===row.trackId);
    if(advisory){
      // Display only. Never set a gate, route, livery or movement field from HTTP.
      if(matches.length===1){
        const l=matches[0];
        row.boardAdvisory={gate:l.gate,from:l.arrival?l.city:'AUS',to:l.arrival?'AUS':l.city};
      }
      continue;
    }
    // Both directions of a turnaround can use the same ticket number.
    // Preserve a unanimous airline match even when the leg is ambiguous.
    const serviceId=matches[0]?.ident;
    if(id.startsWith('SKW') && serviceId && serviceId!==id &&
        matches.every(l=>l.ident===serviceId)){
      row.partnerNumber=ticket[serviceId.slice(0,3)]+serviceId.slice(3);
    }
    if(gateRoute) continue;
    // A missing registration can support a schedule estimate only. No
    // partner, gate, or confirmed route is inferred from a number alone.
    if(!matches.length && candidates.length===1){
      const l=candidates[0];
      if(!l.trackId && l.ident===id && Math.abs(row.at-l.at)<=45*minute)
        row.scheduleLeg=legCode(l);
    }
    if(matches.length>1 && matches.every(l=>l.ident===matches[0].ident &&
        l.arrival===matches[0].arrival && l.at===matches[0].at)){
      row.boardOptions=[...new Set(matches.map(legCode))];
    }
    if(matches.length!==1) continue;
    row.boardLeg=legCode(matches[0]);
  }
}

// Only the fixed AUS pair may use HTTP.
// URLs are operator settings, never taken from browser input.
export function boardEnabled(env){
  if(['aus-advisory','aus-turns'].includes(env.WEBFIDS_ENABLED)) return true;
  if(env.WEBFIDS_ENABLED!=='true') return false;
  try {
    return [env.WEBFIDS_ARRIVALS_URL,env.WEBFIDS_DEPARTURES_URL].every(value=>{
      const u=new URL(value);
      return u.protocol==='https:' && !u.username && !u.password;
    });
  } catch { return false; }
}

// The loopback preview and the Worker consume the same two XML documents.
// Reject redirects and cap streamed data even without a Content-Length.
export async function readBoard(arrivalsUrl,departuresUrl,now,load=fetch,timeout=2400){
  const read=async(url,arrival)=>{
    // Workers can reject redirect:'error' before sending a request. Manual
    // keeps the original URL and the status check below rejects every 3xx.
    const r=await load(url,{redirect:'manual',signal:AbortSignal.timeout(timeout)});
    if(!r.ok || Number(r.headers.get('Content-Length'))>4000000) throw Error('Board unavailable');
    const reader=r.body.getReader(),decoder=new TextDecoder();
    let size=0,xml='';
    for(;;){
      const {value,done}=await reader.read();
      if(done) break;
      if((size+=value.byteLength)>4000000){
        await reader.cancel();
        throw Error('Oversized board');
      }
      xml+=decoder.decode(value,{stream:true});
    }
    return parseBoard(xml+decoder.decode(),arrival);
  };
  const [arrivals,departures]=await Promise.all([read(arrivalsUrl,true),read(departuresUrl,false)]);
  return {airport:'AUS',fetched:new Date(now).toISOString(),arrivals,departures,
    scheduledDepartures:departures.filter(f=>!f.actualOut)};
}

export function boardEvents(board,now,token){
  const events=gateEvents({status:200,data:board},now,120*minute);
  for(const event of events){
    const row=board.arrivals.find(f=>service(f)===event.ident && Date.parse(f.actualIn)===event.at &&
      f.gateIn?.replace(/^0+/,'')===event.gate && f.type===event.type && !f.cancelled && !f.diverted);
    if(/^[A-Z0-9]{4,10}$/.test(row?.registration||'')) event.trackId=token(tail(row.registration));
  }
  return events;
}

// Public display fields only. Keep through-flight destinations and flights without
// a stand, tail, known aircraft type or matching position. Never send raw XML.
export const displayDepartures=(flights,now,historyMinutes=0)=>displayFlights(flights,now,false,historyMinutes);
export const displayArrivals=(flights,now,historyMinutes=30)=>displayFlights(flights,now,true,historyMinutes);
function displayFlights(flights,now,arrival,historyMinutes){
  const result=[];
  for(const f of flights||[]){
    if(!arrival && (f.actualOut || /^Departed\b/i.test(f.status)) && (!historyMinutes || !Number.isFinite(Date.parse(f.actualOut)))) continue;
    const scheduled=Date.parse(arrival?f.scheduledIn:f.scheduledOut);
    const estimate=Date.parse(arrival?f.estimatedIn:f.estimatedOut);
    const actual=Date.parse(arrival?f.actualIn:f.actualOut);
    const at=Number.isFinite(actual)?actual:Number.isFinite(estimate)?estimate:scheduled;
    const code=arrival?f.from:f.to, gate=arrival?f.gateIn:f.gateOut;
    if(!Number.isFinite(at) || at<(Math.floor(now/minute)-historyMinutes)*minute ||
       !/^[A-Z0-9]{2,3}\d{1,4}[A-Z]?$/.test(f.ident) || !/^[A-Z]{3}$/.test(code)) continue;
    const status=f.cancelled?'Canceled':f.diverted?'Diverted':Number.isFinite(actual)?(arrival?'Arrived':'Departed'):Number.isFinite(estimate)?'Estimated':
      /^(On Time|Boarding|Delayed|Final Call|Gate Closed)$/i.test(f.status)?f.status:'Scheduled';
    result.push({at,scheduledAt:scheduled,number:f.ident,code,...(arrival && Number.isInteger(f.carousel) && f.carousel>=1 && f.carousel<=8 ? {carousel:f.carousel} : {}),gate:/^[A-Z0-9]{1,5}$/.test(gate||'')?gate.replace(/^0+(?=\d)/,''):'',
      city:/^[\p{L} .,'’/-]{1,48}$/u.test(f.city||'')?f.city:code,status});
  }
  return result.sort((a,b)=>a.at-b.at || a.number.localeCompare(b.number));
}

// Only board events with a unique track, gate and adjacent city can start
// a display estimate. Never present a timetable alone as an observed departure.
export function boardMovements(board,now,token){
  const movements=new Map(), ambiguous=new Set();
  for(const arrival of [false,true]){
    for(const f of (arrival?board.arrivals:board.departures)){
      const at=Date.parse(arrival?f.estimatedIn:f.actualOut);
      const minutes=(at-now)/minute;
      if(!Number.isFinite(at) || (arrival ? f.actualIn || minutes<=0 || minutes>15 :
          minutes>0 || minutes< -15) || f.cancelled || f.diverted) continue;
      const ident=service(f), gate=(arrival?f.gateIn:f.gateOut)?.replace(/^0+/,'');
      const city=arrival?f.from:f.to, reg=f.registration;
      if(!ident || !f.type || !/^[A-Z0-9]{4,10}$/.test(reg||'') ||
         !/^(?:[1-9]|[12]\d|3[0-7])$/.test(gate) || gate==='13' ||
         !/^[A-Z]{3}$/.test(city) || city==='AUS') continue;
      const key=[reg,ident,f.type,gate,city,at,arrival].join('/');
      const prior=movements.get(reg);
      if(prior && prior.key!==key) ambiguous.add(reg);
      movements.set(reg,{key,ident,type:f.type,gate,city,at,arrival});
    }
  }
  const rows=[];
  for(const [reg,{key,...event}] of movements){
    if(ambiguous.has(reg) || [...movements.values()].some(m=>m.ident===event.ident && m.key!==key)) continue;
    const special=commercial.specialPaint(event.ident.slice(0,3),event.type,reg);
    rows.push({...event,trackId:token(reg),...(special?{special}:{})});
  }
  return rows;
}

export async function readGateCache(kv,env,now,load,token){
  if(!boardEnabled(env)) return;
  const advisory=env.WEBFIDS_ENABLED==='aus-advisory';
  const turns=env.WEBFIDS_ENABLED==='aus-turns';
  const key=turns?'ausTurns':advisory?'ausAdvisoryLegs':'publicGateEvents';
  let cache=kv.get(key);
  if(!cache || now>=cache.retry){
    const retry=now+minute;
    try {
      const urls=advisory||turns?ausBoard:[env.WEBFIDS_ARRIVALS_URL,env.WEBFIDS_DEPARTURES_URL];
      const board=await readBoard(...urls,now,load,advisory?1500:2400);
      const ids=new Map();
      const identify=reg=>{
        if(!ids.has(reg)) ids.set(reg,token('tail:'+reg));
        return ids.get(reg);
      };
      const events=advisory?[]:boardEvents(board,now,identify);
      const exits=turns?board.departures.flatMap(f=>{
        const at=Date.parse(f.actualOut);
        return !f.cancelled && at<=now && now-at<14*60*minute && /^[A-Z0-9]{4,10}$/.test(f.registration)
          ? [{at,trackId:identify(f.registration)}]:[];
      }):[];
      const legs=boardLegs(board,now,identify);
      const movements=turns?boardMovements(board,now,identify):[];
      // Resolve daily IDs before caching. Never persist registrations or XML.
      await Promise.all([...events,...legs,...exits,...movements].map(async row=>{
        if(row.trackId) row.trackId=await row.trackId;
      }));
      cache={retry,at:now,events,legs,exits,movements};
      if(turns){
        cache.display=displayDepartures(board.departures,now);
        cache.arrivals=displayArrivals(board.arrivals,now);
      }
    } catch { cache={...cache,retry}; }
    kv.put(key,cache);
  }
  if(cache.events && now-cache.at<2*minute) return cache;
}

export function publicGates(kv,env,now,report,cache){
  if(!cache) return report;
  if(env.WEBFIDS_ENABLED==='aus-advisory'){
    attachLegs(report.aircraft,cache.legs,true);
    return report;
  }
  if(env.WEBFIDS_ENABLED==='aus-turns'){
    attachLegs(report.aircraft,cache.legs,true);
    const candidates=cache.events.filter(e=>e.trackId && now-e.at<=120*minute && e.gate!=='13' &&
      (e.from && e.from!=='AUS' || e.boardOptions?.length));
    const events=reconcileGates(candidates,report.aircraft,kv,{strict:true});
    // Keep flight planning and physical coordinates independent of HTTP data.
    const {stands}=attachGates(report,events,'AUS WebFIDS',{turnsOnly:true});
    if(report.recentParked) report.recentParked=report.recentParked.filter(r=>
      !cache.exits.some(d=>d.trackId===r.trackId && d.at>=r.at));
    const movements=report.gatesOnly && cache.movements?.filter(m=>
      !stands.some(s=>s.trackId===m.trackId || s.gate===m.gate || s.ident===m.ident || s.outbound===m.ident));
    return {...report,stands,boardSource:'AUS WebFIDS',...(movements?.length?{movements}:{})};
  }
  const events=reconcileGates(cache.events,report.aircraft,kv);
  delete report.recentParked;
  const result=attachGates(report,events,'AUS WebFIDS');
  attachLegs(result.aircraft,cache.legs||[]);
  return {...result,boardSource:'AUS WebFIDS'};
}

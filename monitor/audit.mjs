import {parseBoard,ausBoard} from '../worker/webfids.mjs';
import {service} from '../worker/gates.mjs';
import commercial from '../airport/commercial.js';
const inc=(map,key)=>{map[key]=(map[key]||0)+1};
export function boardAudit(xml,arrival,catalog,sink,collect){
  const unknown={},exceptions={},routes=new Set();
  const pending=[];
  const board=parseBoard(xml,arrival,(type,code,row)=>{
    if(!type)inc(unknown,/^[A-Z0-9]{2,4}$/.test(code)?code:'other');
    if(!type&&collect)pending.push([code,row]);
  });
  // Capture before airline eligibility filtering, including charter-only boards.
  for(const [code,row] of pending)collect(code,row);
  let total=0,missingGate=0;
  for(const f of board){
    const id=service(f);
    if(!id||f.cancelled||f.diverted)continue;
    total++;
    if(!(f.gateIn||f.gateOut))missingGate++;
    const key=id.slice(0,3)+'-'+f.type;
    const verdict=catalog[key]||'missing';
    if(f.type&&verdict!=='exact')inc(exceptions,verdict+' '+key);
    if(f.type)routes.add(id+'/'+f.type);
  }
  if(!total)throw Error('empty');
  // Eligibility for display differs from the aircraft-model audit's total.
  const display=sink?.board(board,arrival);
  return {total,missingGate,unknown,exceptions,routes,display};
}
export async function read(url,parse,headers={}){
  try{
    const r=await fetch(url,{headers,redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(12000)});
    if(!r.ok)return {error:'HTTP '+r.status};
    if(Number(r.headers.get('content-length'))>4000000)return {error:'oversize'};
    const body=await r.text();
    if(body.length>4000000)return {error:'oversize'};
    return parse(body);
  }catch{return {error:'fetch or parse'};}
}
export async function sample(catalog,key,board=true,sink,collect){
  const requests=board?ausBoard.map((url,i)=>read(url,x=>boardAudit(x,i===0,catalog,sink,collect))):[null,null];
  if(key)requests.push(read('https://api.flyitalyadsb.com/v2/lat/30.1945/lon/-97.6699/dist/12',body=>{
    const data=JSON.parse(body),ac=data.ac||data.aircraft;
    if(!Array.isArray(ac))throw Error();
    sink?.positions(ac,data.now);
    const hits=[],exceptions={};
    let stale=0,ground=0,moving=0;
    for(const a of ac){
      const ident=String(a.flight||'').trim().toUpperCase(),type=a.t;
      if(!commercial.passenger({ident,type})||!/^[A-Z0-9]{2,4}$/.test(type||'')||!Number.isFinite(a.lat)||!Number.isFinite(a.lon))continue;
      if(!Number.isFinite(a.seen_pos)||a.seen_pos>30){stale++;continue}
      hits.push(ident+'/'+type);
      if(a.alt_baro==='ground'){ground++;if(a.gs>=2)moving++}
      const code=ident.slice(0,3)+'-'+type;
      if(!catalog[code])inc(exceptions,'missing '+code);
    }
    return {total:hits.length,hits,stale,ground,moving,exceptions};
  },{'X-Api-Key':key,'User-Agent':'OpenAUS-observer/1.0'}));
  const [arrivals,departures,adsb]=await Promise.all(requests);
  if(adsb?.hits){
    if(arrivals?.routes&&departures?.routes)adsb.exactBoardMatches=adsb.hits.filter(id=>arrivals.routes.has(id)||departures.routes.has(id)).length;
    delete adsb.hits;
  }
  if(!board)return {adsb};
  delete arrivals.routes;delete departures.routes;
  return {arrivals,departures,...(adsb?{adsb}:{})};
}
export function record(day,results){
  day.samples++;
  for(const [feed,r] of Object.entries(results)){
    const stats=day.feeds[feed]??={checks:0,failures:0,peak:0,issues:{}};
    stats.checks++;
    if(r.error){stats.failures++;continue}
    stats.peak=Math.max(stats.peak,r.total);
    for(const [name,n] of [...Object.entries(r.exceptions||{}),...Object.entries(r.unknown||{}).map(([k,v])=>['unmapped '+k,v])]){
      if(Object.keys(stats.issues).length>=80&&!stats.issues[name])continue;
      const issue=stats.issues[name]??={samples:0,peak:0};
      issue.samples++;issue.peak=Math.max(issue.peak,n);
    }
  }
}

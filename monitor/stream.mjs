import {boardLegs,displayArrivals,displayDepartures,boardEvents} from '../worker/webfids.mjs';
import {service} from '../worker/gates.mjs';
import {feeds} from '../worker/feeds.mjs';
import commercial from '../airport/commercial.js';

const stamp=s=>Date.parse(s)/1000||null;
const allowed=s=>/^[A-Z]{3}[0-9]{1,4}[A-Z]?$/.test(s||'')&&commercial.passenger({ident:s});
const airport=s=>s==='MPTO'?'PTY':s?.replace(/^K(?=[A-Z]{3}$)/,'');
const direction=(a,b)=>airport(b)==='AUS'?'A':airport(a)==='AUS'?'D':null;

export const boardLifetime=90000;
// Only display is durable. A restored timetable must never recreate movement
// events, track associations or occupied stands from a previous instance.
export class History{
  display={};
  fixes=[];
  boards={};
  ids=new Map();
  opaque(key,now){
    let item=this.ids.get(key);
    if(!item){item={id:crypto.randomUUID()};this.ids.set(key,item)}
    item.last=now;
    return item.id;
  }
  positions(ac,when,now=Date.now()){
    const ms=when<1e11?when*1000:when;
    // Match both providers in memory. Only random track IDs leave the observer.
    const ids=new Map();
    ids.board=true;
    const {aircraft}=feeds.traffic.parse(JSON.stringify({ac,now:ms}),now,ids);
    this.last=now;
    this.fixes=this.fixes.filter(e=>now-e.received*1000<60000);
    for(const a of aircraft){
      if(!allowed(a.ident))continue;
      const id='fia'+this.opaque(ids.get(a)||a.ident,now);
      this.fixes.push({...a,source:'fia',id,trackId:id,t:a.at/1000,received:now/1000});
    }
    for(const [key,item] of this.ids)if(now-item.last>300000)this.ids.delete(key);
  }
  board(rows,arrival,now=Date.now()){
    const name=arrival?'arrivals':'departures';
    // Remove registrations and raw board status before retaining the result.
    const safe=arrival?displayArrivals(rows,now,60):displayDepartures(rows,now,60);
    const data={arrivals:arrival?rows:[],departures:arrival?[]:rows};
    const legs=boardLegs(data,now,reg=>'fia'+this.opaque('tail:'+reg,now),true).filter(e=>allowed(e.ident));
    const turns=rows.map(({registration,status,city,...r})=>({...r,
      registration:registration?this.opaque('tail:'+registration,now):''}));
    this.boards[name]={turns,event:{source:'board',received:now/1000,dir:arrival?'A':'D',legs}};
    this.display[name]={at:now,rows:safe};
    return {at:now,count:safe.length};
  }
  read([tracks,flights],now=Date.now()){
    const events=this.fixes.filter(e=>now-e.received*1000<60000);
    const observed=new Set(events.map(e=>e.id));
    const board={asOf:now,arrivals:[],departures:[],stands:[],updated:{arrivals:null,departures:null}};
    for(const name of ['arrivals','departures']){
      const saved=this.display[name];
      if(!Number.isFinite(saved?.at)||saved.at>now||now-saved.at>boardLifetime||!Array.isArray(saved.rows))continue;
      board[name]=saved.rows;
      board.updated[name]=saved.at;
      board.asOf=Math.min(board.asOf,saved.at);
    }
    for(const [k,b] of Object.entries(this.boards)){
      if(board.updated[k]===null)continue;
      events.push({...b.event,legs:b.event.legs.map(l=>({...l,trackId:observed.has(l.trackId)?l.trackId:null}))});
    }
    const {arrivals,departures}=this.boards;
    if(arrivals&&departures&&board.updated.arrivals!==null&&board.updated.departures!==null){
      board.stands=boardEvents({airport:'AUS',fetched:new Date(now).toISOString(),
        arrivals:arrivals.turns,departures:departures.turns,
        scheduledDepartures:departures.turns.filter(f=>!f.actualOut)},now,()=>null)
        .filter(e=>allowed(e.ident)&&/^[A-Z]{3}$/.test(e.from||'')&&e.gate!=='13')
        .map(({ident,type,from,gate,at,outbound,outboundTo})=>{
          const match=arrivals.turns.find(r=>r.registration&&service(r)===ident&&Date.parse(r.actualIn)===at&&
            r.gateIn?.replace(/^0+/,'')===gate);
          const id='fia'+match?.registration;
          return {ident,type,from,gate,at,outbound,outboundTo,...(observed.has(id)?{liveTrack:id}:{})};
        });
    }
    for(const r of tracks){
      const ident=r['flightPlan/acid'],lat=+r['track/lat'],lon=+r['track/lon'],alt=+r['track/reportedAltitude'];
      const t=stamp(r['track/mrtTime']),dir=direction(r['enhancedData/departureAirport'],r['enhancedData/destinationAirport']);
      if(!dir||!allowed(ident)||!t||!Number.isFinite(alt)||!(Math.hypot((lat-30.1945)*60,(lon+97.6699)*51.86)<12.1)||!r['track/trackNum'])continue;
      const id='tais'+this.opaque('t:'+r['track/trackNum'],now);
      events.push({source:'tais',received:r.received/1000,id,ident,dir,t,lat,lon,alt,knots:0});
    }
    for(const r of flights){
      const ident=r['flightIdentification/aircraftIdentification'],a=r['departure/departurePointText'],b=r['arrival/destinationPointText'];
      const dir=direction(a,b),key=r['flightIdentification/tfdmId'];
      if(!allowed(ident)||!dir||!key)continue;
      const city=airport(dir==='A'?a:b),rw=r[(dir==='A'?'arrival':'departure')+'/runwayAssigned/runwayDesignator'];
      const runway=/^(18|36)[LR]$/.test(rw||'')?rw:null;
      events.push({source:'tfdm',received:r.received/1000,ident,dir,city:/^[A-Z]{3}$/.test(city)?city:null,
        runway,hasRunway:!!runway,id:this.opaque('f:'+key,now),
        times:['arrival/runwayArrivalTime/estimated/time','departure/offBlockTime/initial','departure/runwayDepartureTime/estimated/time'].map(k=>stamp(r[k]))});
    }
    return {now,asOf:this.last||0,events:events.sort((a,b)=>a.received-b.received),board};
  }
}

import {DisplayMovement,callsign,playoutDelay} from './combined-movement.mjs';

let privateView=false;
export function configure(value){privateView=value}
const listeners=new Set();
let latest,anchor;
const key='grounds-fallback';
function switchMode(replay){
  if(replay)sessionStorage.setItem(key,'1');
  else sessionStorage.removeItem(key);
  location.reload();
}
async function load(mode){
  const r=await fetch('/api/positions',{method:'POST',headers:{'X-AUS-Demand':mode},
    cache:'no-store',signal:AbortSignal.timeout(6000)});
  if(privateView&&r.status===404)location.replace('/unlock');
  if(!r.ok)throw Error('No positions');
  return r.json();
}
function fresh(s){
  return s&&!s.schedule.reason&&s.now-s.asOf<=30000&&s.asOf<=s.now;
}
function viewerBoard(s){
  const b=s.board;
  if(b.updated)return b;
  // During a rolling deployment the previous observer still sends one
  // board event per successful direction, including a confirmed empty list.
  const time=(name,dir)=>b[name].length||s.events.some(e=>e.source==='board'&&e.dir===dir)?b.asOf:null;
  return {...b,updated:{arrivals:time('arrivals','A'),departures:time('departures','D')}};
}
export async function prime(){
  latest=await load('explore');
  anchor=latest.now-performance.now();
}
export function subscribe(fn){
  listeners.add(fn);
  if(latest)fn(viewerBoard(latest),0);
  return ()=>listeners.delete(fn);
}
export function recover(){
  let healthy=0,previous=0;
  async function check(){
    let s;
    if(!document.hidden){
      try{s=await load('explore')}catch{}
      if(!fresh(s))healthy=0;
      else if(s.asOf>previous){healthy++;previous=s.asOf}
      if(healthy>=2)return switchMode(false);
    }
    setTimeout(check,s?.schedule.reason?60000:8500);
  }
  setTimeout(check,8500);
}
export function start(ctx,present,$){
  const A=window.AUS,engine=new DisplayMovement({A,glide:A.glide(A.field)});
  const rows=new Map(),seen=new Map();
  const about=document.getElementById('aircraft-sources');
  if(about&&!privateView)about.innerHTML='<p>Position data from <a href="https://flyitalyadsb.com/">FlyItalyADSB</a>, filtered and interpolated under <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>. Aircraft are shown about 12 seconds behind live reports. Gate occupancy is estimated from the AUS flight board. Confirm gates with your airline. For visualization only.</p>';
  else if(about)about.innerHTML='<p>Live tracks from <a href="https://flyitalyadsb.com/">FlyItalyADSB</a> (CC BY-SA 4.0) and FAA TAIS. Flight events from FAA TFDM and gate estimates from the AUS flight board. Positions are interpolated with a 12-second delay. Confirm gates with your airline.</p>';
  let board={},lastGood=performance.now(),lastBoard=0;
  const clock=()=> (anchor+performance.now())/1000;
  const stats=A.previewHealth={feeds:{fia:0,tais:0,tfdm:0,board:0},packets:0};
  // Fill short render gaps on slower GPUs without ingesting future observations.
  function advanceTo(now){
    const last=Math.max(engine.engine.now??-Infinity,engine.engine.last);
    if(Number.isFinite(last)&&now-last>.2){
      for(let t=Math.max(last+.1,now-1.2);t<now-.05;t+=.1)engine.frame(t);
    }
  }
  function apply(s){
    if(!fresh(s))return;
    anchor??=s.now-performance.now();
    const now=clock();
    advanceTo(now);
    lastGood=performance.now();
    latest=s;
    board=viewerBoard(s);
    stats.interval=s.schedule.interval;
    stats.packets++;
    for(const [k,t] of seen)if(now-t>120)seen.delete(k);
    for(const [id,e] of rows)if(now-e.t>120)rows.delete(id);
    for(const raw of s.events){
      const k=[raw.source,raw.id,raw.dir,raw.received,raw.t].join('/');
      if(seen.has(k)){
        // A track can become visible between two snapshots of the same
        // board. The observer then supplies the previously withheld ID.
        if(raw.source==='board')engine.updateLabel(raw);
        continue;
      }
      const e={...raw,received:Math.min(now,Math.max(raw.received,engine.engine.now??0,engine.engine.last))};
      if(e.source==='fia'||e.source==='tais'){
        const [x,z]=ctx.kit.fromLatLon(e.lat,e.lon),ground=e.alt==='ground';
        Object.assign(e,{x,z,ground,height:ground?0:Math.max(1,(e.alt-542)*.3048),
          ident:callsign(e.ident),at:e.t*1000,trackId:e.id});
        const id=e.source==='fia'?e.id:'tais:'+e.id;
        if(e.source==='tais')e.type=[...rows.values()].find(r=>r.source==='fia'&&r.ident===e.ident)?.type||
          s.events.find(b=>b.source==='board'&&b.dir===e.dir)?.legs.find(r=>callsign(r.ident)===e.ident)?.type;
        rows.set(id,e);
      }
      engine.ingest(e);seen.set(k,e.received);stats.feeds[e.source]++;
    }
    // Close the interval at receipt as well as at paint. Otherwise a
    // packet just before a slow frame can split an unseen gap in two.
    engine.frame(now);
    // The oldest timestamp can stay fixed while the other side recovers.
    const revision=board.updated.arrivals+'/'+board.updated.departures;
    if(revision!==lastBoard){
      lastBoard=revision;
      for(const fn of listeners)fn(board,0);
    }
    ctx.waiting?.(false,true);
    for(const [selector,text] of [['.ui-source',privateView?'Private live - '+playoutDelay+'s delay':'Live*'],
      ['[data-feed-credit]',privateView?'FlyItalyADSB / FAA / AUS':'FlyItalyADSB / AUS'],['[data-reported]','Live - estimated gates '],
      ['.ui-hint',privateView?'Private live preview - gate occupancy estimated':'Live positions - gate occupancy estimated']]){
      const node=$(selector);if(node&&node.textContent!==text)node.textContent=text;
    }
  }
  async function poll(){
    if(!document.hidden){
      const f=ctx.ui.selected?.flight;
      let s;
      try{s=await load(f?.live&&!f.row?.inferredGate?'follow':'explore')}catch{}
      if(s?.schedule.reason||(!fresh(s)&&performance.now()-lastGood>=16000))return switchMode(true);
      apply(s);
    }
    setTimeout(poll,2000);
  }
  apply(latest);
  setTimeout(poll,2000);
  return ()=>{
    if(!stats.packets)return [];
    const now=clock();
    advanceTo(now);
    const frame=engine.frame(now);
    const moved=present(frame,rows,board,(now-playoutDelay)*1000);
    stats.poses=frame.size;stats.rendered=moved.length;
    stats.moving=moved.filter(p=>p.flight.row.knots>2).length;
    stats.gates=ctx.aircraft?.filter(p=>p.flight?.row?.inferredGate).length;
    return moved;
  };
}

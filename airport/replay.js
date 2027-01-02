// One recorded Austin day. The operator chooses the mode in live.js.
// Only processed airline observations are included. See docs/MOVEMENT-REPLAY.md.
(() => {
  // The homepage reads the same files from one folder up.
  const here=globalThis.document?.currentScript?.src;
  const day=86400000;
  // Transponders report altitude as if the air pressure were always 29.92 inches. That day it was 30.27 to 30.46, so
  // every reading is 300 to 500 ft low. These are the KAUS altimeter settings at each hour from midnight, Austin time.
  const PRESSURE=[30.34,30.35,30.36,30.37,30.38,30.38,30.39,30.42,30.43,30.45,30.46,30.45,30.42,30.37,30.33,30.30,30.29,30.29,30.29,30.28,30.29,30.29,30.29,30.28,30.27];
  function seaLevel(alt,ms){
    if(typeof alt!=='number' || alt>18000) return alt;   // above 18,000 ft everyone flies by the standard setting
    const h=Math.max(0,Math.min(23.999,ms/3600000)),i=Math.floor(h),inches=PRESSURE[i]+(PRESSURE[i+1]-PRESSURE[i])*(h-i);
    return Math.round((alt+145366.45*((inches/29.92126)**0.190284-1))/25)*25;
  }
  const local=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',
    hourCycle:'h23',hour:'2-digit',minute:'2-digit',second:'2-digit'});
  function clock(now){
    const [h,m,s]=local.format(now).split(':').map(Number);
    const origin=((h*60+m)*60+s)*1000+now%1000;
    return wall=>((origin+wall-now)%day+day)%day;
  }
  // Adjacent airport estimates for gaps in the standing routes on this
  // recording only. Track IDs distinguish reused flight numbers (see SOURCES).
  const origins={
    AAL2677:'ORD', AAL2778:'MIA', AAL417:'JFK', AAY1365:'SRQ', AAY433:'DSM',
    DAL1060:'ATL', DAL2468:'MCO', DAL2499:'CUN', ENY3841:'DFW', SKW5803:'SFO',
    SWA117:'HOU', SWA1232:'STL', SWA130:'DAL', SWA1336:'ELP', SWA1385:'ELP',
    SWA1887:'ELP', SWA2136:'LAS', SWA2184:'HRL', SWA2197:'IND', SWA221:'DEN',
    SWA2283:'LAS', SWA2908:'ELP', SWA2974:'SJC', SWA3070:'MIA', SWA3084:'MKE',
    SWA3137:'MSY', SWA3193:'OAK', SWA322:'ECP', SWA3265:'OKC', SWA3286:'OMA',
    SWA329:'HRL', SWA3530:'TUL', SWA3572:'PSP', SWA3681:'SAN', SWA398:'PIT',
    SWA4217:'TPA', SWA4405:'RNO', SWA440:'DEN', SWA4499:'BWI', SWA4575:'SAN',
    SWA487:'BNA', SWA643:'DEN', SWA653:'MEM', SWA732:'AMA', SWA856:'BUR',
    UAL747:'ORD', UAL8274:'IAH'
  };
  const destinations={
    AAL2677:'ORD', AAL2778:'MIA', AAL417:'JFK', AAY1384:'SRQ', AAY441:'DSM',
    DAL2319:'ATL', DAL2509:'CUN', DAL2630:'SJD', ENY3841:'DFW', SKW4048:'PHX',
    SKW4642:'SFO', SKW6494:'ASE', SWA1179P:'OAK', SWA117:'DEN', SWA1185:'FLL',
    SWA123:'ABQ', SWA1336:'TPA', SWA1378:'OAK', SWA162:'ABQ', SWA204:'AMA',
    SWA2183:'SLC', SWA2285:'MEM', SWA2737:'BNA', SWA294:'CMH', SWA2955:'SEA',
    SWA301:'DAL', SWA322:'DEN', SWA329:'ELP', SWA345:'IND', SWA349:'JAX',
    SWA352:'LAS', SWA368:'HRL', SWA370:'MCO', SWA372:'MCO', SWA380:'MDW',
    SWA389:'MSY', SWA399:'OMA', SWA411:'PIT', SWA4216:'TPA', SWA428:'SJC',
    SWA429:'SJC', SWA435:'SNA', SWA440:'TPA', SWA4717:'ATL', SWA471:'DEN',
    SWA4852:'LGB', SWA528:'DAL', SWA597:'MIA', SWA745:'ELP', SWA843:'ELP',
    SWA934:'HRL', UAL2196:'IAH', 'hist205/SWA375':'MCO', 'hist304/SWA375':'PHX'
  };
  function open(data,wall=Date.now(),fixture=null){
    const {frames,events,start,step,source}=data;
    if(start!==Date.UTC(2026,11,27,6) || step!==25000 || frames.length*step!==day ||
       !Array.isArray(events) || !frames.every(Array.isArray)) throw Error('Incomplete AUS replay');
    const elapsed=clock(wall);
    if(fixture && (fixture.start!==start || fixture.end!==start+day || fixture.step!==step ||
       fixture.legs.length!==events.length || fixture.legs.some((e,i)=>e.id!==events[i].id ||
       e.at!==events[i].at || e.ident!==events[i].ident || e.arrival!==events[i].arrival)))
      throw Error('AUS board does not match recorded flights');
    // Use the transition on the same physical track and callsign even on a
    // cold start. A motion estimate can briefly point the opposite way.
    const transitions=new Map();
    for(const event of events){
      const key=event.id+'/'+event.ident;
      if(!transitions.has(key)) transitions.set(key,[]);
      transitions.get(key).push(event);
    }
    // Some tracks lack a transition in the board export. Index their
    // observed climbs and descents for route display only. Never change the
    // actual movement queues, the observations or the board.
    const guidance=new Map();
    for(const frame of frames) for(const r of frame){
      if(r.alt==='ground' || !(Math.abs(r.climb)>=400)) continue;
      const key=r.trackId+'/'+r.ident;
      if(transitions.has(key) || key==='hist352/SKW5803') continue;
      if(!guidance.has(key)) guidance.set(key,[]);
      guidance.get(key).push({at:r.at,arrival:r.climb<0});
    }
    // Overnight aircraft still transmitting their inbound number, an arrival
    // with a temporary climb, and one anomalous ID bracketed by two SWA1378 taxi reports.
    const parked=new Set(['hist622/DAL1060','hist530/DAL2468','hist503/UAL747',
      'hist138/DAL2260','hist163/DAL381','hist391/SKW4028','hist68/SKW3669']);
    function leg(row){
      if(!(row.at>=start && row.at<start+day)) return;
      const key=row.trackId+'/'+row.ident;
      // The export only includes ENY3841's takeoff. It also landed at
      // 19:11, before the return trip to Dallas on the same callsign.
      let best;
      if(parked.has(key) || key==='hist352/SKW5803') best={at:row.at,arrival:true};
      if(key==='hist94/SWA1179P') best={at:row.at,arrival:false};
      if(key==='hist303/ENY3841' && !row.simulatedBoard)
        best={at:start+(19*60+11)*60000,arrival:true};
      const choices=transitions.get(key) || guidance.get(key) || [];
      for(const event of choices){
        if(row.simulatedBoard && (row.departureOnly ? event.arrival : !event.arrival)) continue;
        if(!best || Math.abs(event.at-row.at)<Math.abs(best.at-row.at)) best=event;
      }
      if(!best) return;
      const airports=best.arrival?origins:destinations;
      const other=airports[key] || airports[row.ident];
      return {at:best.at,direction:best.arrival?'arrival':'departure',
        scheduleLeg:other && (best.arrival?other+'-AUS':'AUS-'+other)};
    }
    function frame(i){
      const fetched=start+i*step;
      const aircraft=frames[i].map(r=>({...r,alt:seaLevel(r.alt,r.at-start),seaLevel:!(r.alt>18000)}));
      // Match the next recorded event on this track, never the simulated board.
      const outbound=[],inbound=[];
      for(const r of aircraft){
        if(r.alt!=='ground') continue;
        const matches=transitions.get(r.trackId+'/'+r.ident);
        if(!matches) continue;
        const event=matches.find(e=>e.at>fetched);
        const last=matches.findLast(e=>e.at<=fetched);
        if(event && !event.arrival && event.at-fetched<=900000) outbound.push(r.trackId);
        else if(last?.arrival && fetched-last.at<=900000) inbound.push(r.trackId);
      }
      const stands=fixture?.visits.filter(v=>v.first<=fetched && fetched<v.last &&
        !aircraft.some(r=>r.trackId===v.trackId || r.ident===v.ident || r.ident===v.outbound))
        .map(v=>({...v,at:v.first,gateSource:'Simulated board'}));
      return {source,asOf:fetched,fetched,nextRefresh:fetched+step,aircraft,stands,outbound,inbound,replay:true};
    }
    function sample(now){
      const ms=elapsed(now),index=Math.floor(ms/step);
      return {index,time:start+ms,offset:start+ms-now,wait:step-ms%step,
        report:frame(index),next:index+1<frames.length?frame(index+1):null};
    }
    // The aircraft type seen on a flight, which tells whose ticket a SkyWest plane was flying.
    let types;
    function typeOf(id,ident){
      if(!types){
        types=new Map();
        for (const frame of frames) for (const r of frame) types.set(r.trackId+'/'+r.ident,r.type);
      }
      return types.get(id+'/'+ident);
    }
    function board(now,ahead=3600000,behind=900000){
      const at=start+elapsed(now);
      const result={arrivals:[],departures:[],asOf:at};
      for(const e of fixture?.legs??events){
        // Show events just across midnight in chronological order, without
        // interpolating any aircraft positions across that discontinuity.
        const delta=((e.block??e.at)-at+1.5*day)%day-day/2;
        if(delta< -behind || delta>ahead) continue;
        result[e.arrival?'arrivals':'departures'].push({at:at+delta,number:e.ident,
          gate:e.gate,status:fixture?(e.arrival?(delta<=0?'Arrived':'Expected'):(delta<=0?'Departed':'Scheduled')):
            e.arrival?'Landing':'Takeoff',trackId:e.id,type:typeOf(e.id,e.ident),seen:e.at});
      }
      for(const rows of [result.arrivals,result.departures]) rows.sort((a,b)=>a.at-b.at);
      return result;
    }
    // Every flight number with an aircraft to open at this moment, in the air or parked.
    function present(now){
      const {aircraft,stands}=sample(now).report;
      return new Set([...aircraft,...stands??[]].flatMap(r=>[r.ident,r.outbound]).filter(Boolean));
    }
    // The terminal needs upcoming gate departures, including flights whose
    // transponders are silent. Keep the activity feed's shorter window intact.
    let schedule;
    function terminalBoard(now, describe) {
      if (!schedule) {
        schedule=(fixture?.legs ?? events).map(e=>({
          ...describe({trackId:e.id,ident:e.ident,at:e.at,alt:'ground',type:typeOf(e.id,e.ident)},e.arrival),
          arrival:e.arrival,gate:e.gate,at:e.block ?? e.at,trackId:e.id
        }));
      }
      const asOf=start+elapsed(now);
      // This is a repeating day. Show four hours, extending through quiet
      // periods to fill the small monitor. A flight appears at most once.
      const arrivals=[];
      for(const row of schedule) if(row.arrival){
        const delta=((row.at-asOf+1.5*day)%day)-day/2;
        // Keep five extra minutes so adjacent baggage estimates stay stable.
        if(delta>=-35*60000 && delta<=3600000)
          arrivals.push({...row,at:asOf+delta,status:delta<=0?'Arrived':'Expected'});
      }
      arrivals.sort((a,b)=>a.at-b.at);
      const upcoming=schedule.filter(row=>!row.arrival).map(row=>{
        const delta=((row.at-asOf)%day+day)%day;
        const at=asOf+delta;
        return {...row,at,status:at>=start+day?'Est. +1 day':'Estimated'};
      }).sort((a,b)=>a.at-b.at);
      const departures=upcoming.filter((r,i)=>i<11 || r.at<=asOf+4*3600000);
      const nextChange=Math.min(start+day,departures.length ? departures[0].at+1 : Infinity);
      return {asOf,departures,arrivals,replay:true,nextChange};
    }
    return {sample,board,present,terminalBoard,leg};
  }
  async function read(path){
    const r=await fetch(here?new URL(path,here):path);
    if(!r.ok) throw Error('AUS replay unavailable');
    const stream=r.body.pipeThrough(new DecompressionStream('gzip'));
    return new Response(stream).json();
  }
  async function load(){
    const [data,fixture]=await Promise.all([read('aus-20261227.bin'),read('board-20261227.bin')]);
    return open(data,Date.now(),fixture);
  }
  window.AUS.replay={load,open,clock};
})();

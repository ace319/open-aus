// Three independent visible-tab subscriptions. The server owns the refresh
// schedule so even a page opened halfway through a cache window stays in sync.
// Public deployments have one traffic policy. Local tools can still select
// deterministic scenes, recorded samples and private replay fixtures.
(() => {
  const AUS=window.AUS;
  // Operator-only switch. Use 'auto' for live with fallback, 'simulation'
  // for the procedural fleet, or 'replay' for the recorded review day.
  const PUBLIC_TRAFFIC='combined';
  const host=window.location?.hostname;
  const local=['localhost','127.0.0.1','[::1]','aus-preview.test'].includes(host);
  // Explicit local flight modes select their own fleet, even during a public replay.
  const localMode=local ? new URLSearchParams(window.location.search).get('flights') : null;
  const privateView=PUBLIC_TRAFFIC==='preview';
  const preview=privateView || (PUBLIC_TRAFFIC==='combined' && !!host && !local && !!window.document);
  const combined=preview?import('./preview.mjs').then(m=>{m.configure(privateView);return m}):null;
  const replay=preview?sessionStorage.getItem('grounds-fallback')==='1':localMode==='replay' || ((PUBLIC_TRAFFIC==='replay'||PUBLIC_TRAFFIC==='combined') && !localMode && !!(AUS.replay || window.document));
  let archive;
  const hosted=replay || (!!host && !local);
  const clock=new Intl.DateTimeFormat('en-US',{timeZone:'America/Chicago',hour:'numeric',minute:'2-digit',second:'2-digit'});
  const time=ms=>clock.format(ms)+' CT';
  const date=ms=>new Date(ms).toLocaleDateString('en-US',{timeZone:'America/Chicago',month:'short',day:'numeric',year:'numeric'})+' · '+time(ms);
  // Only display links from the attribution markup shipped with this page.
  function credit(node,source){
    if(!node || node.dataset?.source===source) return;
    if(source==='Demo' || source==='Board' || source==='Local ADS-B'){
      node.textContent=source==='Local ADS-B'?'Local ADS-B receiver':source==='Demo'?'Sample aircraft':'AUS WebFIDS';
      node.dataset.source=source;
      return;
    }
    const snippet=document.getElementById(source==='adsb.fi'?'fi-credit':source==='AvioADSB'?'avio-credit':'lol-credit');
    if(!snippet) return;
    node.replaceChildren(...Array.from(snippet.childNodes,n=>n.cloneNode(true)));
    node.dataset.source=source;
  }
  function automatic(q){
    if(hosted) return PUBLIC_TRAFFIC!=='simulation';
    if(q.has('dev') || q.get('aircraft')==='0' || q.get('view')==='ortho') return false;
    if(q.has('flights')) return q.get('flights')==='live';
    return !['pick','scene','season','hover','only','traffic','introAt'].some(k=>q.has(k));
  }
  async function request(name,timeout=12000){
    const pin=name==='traffic' && ['127.0.0.1','localhost'].includes(window.location?.hostname) && pinnedFlight();
    const r=await fetch('/api/aus-'+name+(pin?'?pin='+pin:''),{credentials:'omit',cache:'no-store',signal:AbortSignal.timeout(timeout)});
    const keyRefused=name==='traffic' && r.headers.get('X-AUS-Key')==='refused';
    if(!r.ok) throw Object.assign(Error('Unavailable'),{answered:true,keyRefused,retry:Number(r.headers.get('Retry-After'))||0,limited:r.status===429});
    const data=await r.json();
    if(keyRefused) data.keyRefused=true;
    const serverTime=Date.parse(r.headers.get('date')) || Date.now();
    if(name==='traffic' && (!Array.isArray(data.aircraft)||!Number.isFinite(data.asOf)||
        !Number.isFinite(data.nextRefresh)||data.nextRefresh<=serverTime)) throw Error('Missing or stale position report');
    return {data,received:Date.now(),serverTime};
  }
  async function firstReport(){
    if(replay){
      // Open the grounds even if the local asset is unavailable. Never
      // silently substitute current or simulated traffic for a review day.
      try { archive=await AUS.replay.load(); }
      catch(error){ console.error('Historical traffic',error); }
      return {data:{aircraft:[],replay:true}};
    }
    if(preview){
      await combined.then(m=>m.prime()).catch(()=>{});
      return {data:{aircraft:[]}};
    }
    if(document.hidden) return {due:Date.now()};
    try { return await request('traffic',5000); }
    catch(err){ return {keyRefused:err.keyRefused,cut:!err.answered,due:Date.now()+(err.answered?Math.max(300,err.retry):30)*1000}; }
  }
  function poll(name,seconds,onData,onError,initial=null) {
    let timer, busy=false, due=initial?.due||0, failures=0, cut=!!initial?.cut, stopped=false;
    async function check(){
      clearTimeout(timer);
      if(document.hidden || busy || stopped) return;
      // The homepage can show its gallery or film for several minutes.
      // Use the prefetched traffic once and wait for Explore before polling.
      if(!initial?.data && window.frameElement?.id==='viewer' && window.frameElement.inert){
        window.addEventListener('aus-enter',check,{once:true});
        return;
      }
      if(Date.now()<due) {
        timer=setTimeout(check,due-Date.now()+100);
        return;
      }
      busy=true;
      let report, offset=0;
      try {
        let result=initial?.data?initial:null;
        initial=null;
        if(result && result.received+result.data.nextRefresh-result.serverTime<=Date.now()) result=null;
        const {data,received,serverTime}=result||await request(name);
        const wait=(data.nextRefresh-serverTime)/1000;
        due=received+1000*(Number.isFinite(wait)?Math.max(10,Math.min(name==='traffic' && data.source==='AvioADSB'?900:seconds,wait)):seconds);
        report=data;
        offset=serverTime-received;
        failures=0;
        cut=false;
      } catch(e) {
        const retry=e.retry||0,limited=!!e.limited;
        failures++;
        // No answer at all is usually the visitor's own connection. Look again soon.
        cut=!e.answered;
        due=Date.now()+1000*Math.max(retry,name==='fids'?60:Math.min(cut?300:1800,(cut?30:300)*2**(failures-1)));
        onError(retry,limited,due,e.keyRefused);
      } finally {
        busy=false;
        if(!stopped && !document.hidden) timer=setTimeout(check,Math.max(100,due-Date.now()+100));
      }
      // A rendering exception must never be mistaken for a provider outage.
      if(report) onData(report,offset);
    }
    document.addEventListener('visibilitychange',check);
    const retryOnline=()=>{ if(cut){ due=0; check(); } };
    globalThis.addEventListener?.('online',retryOnline);
    check();
    return { stop(){
      stopped=true; clearTimeout(timer);
      document.removeEventListener?.('visibilitychange',check);
      globalThis.removeEventListener?.('online',retryOnline);
      globalThis.removeEventListener?.('aus-enter',check);
    } };
  }
  const covers={FEW:'Few clouds',SCT:'Scattered clouds',BKN:'Broken clouds',OVC:'Overcast',VV:'Obscured sky'};
  function conditions(r){
    const wind=r.wspd===0?'Calm':r.wspd==null?'':(r.wdir==='VRB'?'Variable wind':r.wdir==null?'Wind':'Wind from '+r.wdir+'°')+
      ' at '+r.wspd+' kt'+(r.wgst?' gusting to '+r.wgst:'');
    return [r.temp!=null?Math.round(r.temp*9/5+32)+'°F / '+Math.round(r.temp)+'°C':'',r.fltCat,
      AUS.effects?.conditions(r).label,covers[r.clouds[0]?.cover]||'Sky clear',r.visib?'Visibility '+r.visib+' mi':'',wind,'Observed '+time(r.obsTime*1000)].filter(Boolean).join(' · ');
  }
  function advisory(e){
    return [e.kind,e.avg?'Average '+e.avg:[e.min,e.max].filter(Boolean).join(' to '),e.trend,e.reason,
      e.reopen?'Reopens '+e.reopen:e.end?'Until '+e.end:''].filter(Boolean).join(' · ');
  }
  // The grounds load live.js before the aircraft bundle.
  const catalog=()=>AUS.commercial || (typeof require==='function' && require('./commercial.js'));
  function mappedType(code){
    const c=catalog();
    return c?.aliases?.[code] || c?.substitute?.[code];
  }
  const operators={SKW:'SkyWest',EDV:'Endeavor Air',ENY:'Envoy Air',JIA:'PSA Airlines',RPA:'Republic Airways',
    ASH:'Mesa Airlines',QXE:'Horizon Air',PDT:'Piedmont Airlines'};
  const specs=new Map();
  function model(row) {
    const code=row.ident.slice(0,3);
    const carrier=Object.keys(window.AUS_PASSENGER_AIRLINES).find(k=>window.AUS_PASSENGER_AIRLINES[k].icao===code);
    const exact=row.type.toLowerCase();
    const type=Object.hasOwn(window.FLEET,exact)?exact:mappedType(row.type);
    const substitute=type!==exact && Object.hasOwn(catalog()?.substitute||{},row.type);
    if(substitute && !catalog().passenger(row))return null;
    const spec=window.FLEET[type];
    if(!spec) return null;
    const partner=code==='SKW'?AUS.skyWestPartner(row,type):undefined;
    const regional=['E75L','E75S','E175'].includes(row.type) && ({ASH:'united',QXE:'alaska'})[code];
    const brand=partner?.brand || carrier || regional || ({SKW:'skywest',ENY:'american',JIA:'american',PDT:'american',EDV:'delta'})[code];
    const livery=spec.liveries[brand]?brand:'house';
    if(!spec.liveries[livery]) return null;
    if(!specs.has(type)) specs.set(type,{...spec,registration:' '});
    const special=row.special && spec.liveries[row.special]?.carrier===brand ? row.special : undefined;
    return {spec:specs.get(type),type,livery,special,carrier,partner,operator:operators[code],substitute};
  }
  // Winter schedule exceptions (docs/SOURCES.md). Use the observation
  // clock, including for replays. A callsign alone can identify several legs.
  const winterLeg=(ident,type,leg,time,dates=['2026-12-27'],course)=>dates.map(date=>({
    ident,type,leg,course,time:Date.parse(date+'T'+time+':00-06:00')
  }));
  // Additional verified adjacent legs. Each row is Austin local time,
  // operating callsign, equipment and the leg touching AUS. An overnight
  // delay belongs to the date the aircraft was actually expected here.
  const localLegs=(date,rows)=>rows.map(([time,id,type,leg,nextDeparture])=>{
    const [entry]=winterLeg(id,type,leg,time,[date]);
    // Once a confirmed departure leaves, the previous leg no longer applies.
    if(nextDeparture) entry.until=Date.parse(date+'T'+nextDeparture+':00-06:00');
    return entry;
  });
  const schedule=new Map();
  for(const leg of [
    ...localLegs('2026-12-24',[
      ['12:50','SKW3876','E75L','DEN-AUS'], ['12:47','JIA5440','CRJ9','PHL-AUS'],
      ['12:45','SWA4997','B738','AUS-DCA']
    ]),
    ...localLegs('2026-12-27',[
      ['18:21','SWA291','B737','AUS-BWI'], ['18:22','SWA2197','B738','IND-AUS','19:21'],
      ['18:27','SWA3138','B38M','MSY-AUS'], ['18:28','SWA2891','B738','MDW-AUS'],
      ['18:34','SWA1336','B737','AUS-TPA'], ['18:52','SWA425','B738','AUS-SEA'],
      ['18:57','SWA3070','B738','MIA-AUS'], ['18:59','SWA2054','B738','DEN-AUS'],
      ['19:02','SWA4852','B738','AUS-LGB'], ['19:04','SWA400','B738','AUS-ONT'],
      ['19:08','SWA324','B737','HRL-AUS'], ['19:09','DAL878','A319','AUS-MIA'],
      ['19:21','SWA2197','B738','AUS-LAX'], ['19:53','EDV4967','CRJ9','AUS-RDU'],
      ['19:58','AAY1595','A320','PVU-AUS'], ['20:09','SWA324','B737','AUS-DEN'],
      ['20:10','AAL596','A319','DFW-AUS','20:46'], ['20:13','SWA4579','B737','SAN-AUS','21:02'],
      ['20:16','SWA409','B38M','DAL-AUS','21:13'], ['20:20','AAL1747','A319','MIA-AUS','21:07'],
      ['20:19','SWA4828','B738','LGB-AUS'], ['20:27','SKW3714','E75L','BZN-AUS'],
      ['20:39','SKW4028','E75L','CMH-AUS'], ['20:43','DAL2468','BCS3','MCO-AUS'],
      ['20:54','SWA3391','B738','PHX-AUS'], ['21:02','SWA4579','B737','AUS-LBB'],
      ['21:04','SWA418','B738','AUS-RDU'], ['21:07','AAL1747','A319','AUS-MIA'],
      ['21:13','SWA409','B38M','AUS-PHX'], ['21:27','SWA4741','B38M','LAX-AUS'],
      ['21:36','DAL1060','A321','ATL-AUS'], ['21:39','SWA447','B737','SLC-AUS'],
      ['21:52','SWA4575','B738','SAN-AUS'], ['22:08','SWA208','B737','DEN-AUS'],
      ['22:14','SWA447','B737','AUS-MCI'], ['22:15','SWA359','B737','BNA-AUS'],
      ['22:16','SKW3669','E75L','DEN-AUS'], ['22:28','SWA344','B737','FLL-AUS'],
      ['22:50','UAL747','B738','ORD-AUS'], ['22:55','SWA359','B737','AUS-LAS'],
      ['22:57','SWA424','B738','AUS-SAN'], ['23:03','SWA385','B737','AUS-HRL'],
      ['23:05','SWA957','B737','BWI-AUS'], ['23:17','SWA1340','B737','DAL-AUS'],
      ['23:36','SWA194','B737','ATL-AUS']
    ]),
    ...localLegs('2026-12-28',[
      ['00:31','SWA1889','B38M','ELP-AUS'], ['00:35','SWA187A','B38M','ABQ-AUS'],
      ['02:01','SWA3862','B38M','SJC-AUS'], ['02:08','SWA431','B38M','LAS-AUS'],
      ['05:30','SWA370','B738','AUS-MCO'], ['06:00','SWA1185','B737','AUS-FLL'],
      ['06:00','SWA2183','B737','AUS-SLC'], ['06:45','SWA389','B38M','AUS-MSY'],
      ['06:50','SWA4217','B738','TPA-AUS'], ['07:10','SKW3650','E75L','AUS-MCI'],
      ['07:25','SKW3876','E75L','AUS-DEN'], ['07:28','DAL2509','B738','AUS-CUN'],
      ['07:30','SWA1385','B38M','ELP-AUS'], ['07:50','SWA484','B38M','BNA-AUS'],
      ['07:55','SWA329','B737','HRL-AUS'], ['08:10','SWA428','B38M','AUS-SJC'],
      ['08:25','SKW3960','E75L','AUS-BNA'], ['08:30','SWA329','B737','AUS-ELP'],
      ['08:30','SWA435','B38M','AUS-SNA'], ['08:55','SWA123','B737','AUS-ABQ'],
      ['09:04','AAY539','A320','GRR-AUS']
    ]),
    ...winterLeg('SWA878','B737','AUS-CVG','14:35',['2026-12-27','2026-12-28']),
    ...localLegs('2026-12-28',[
      ['14:20','SWA429','B737','AUS-SJC'],
      ['14:15','SWA2285','B38M','AUS-MEM'], ['14:15','SWA2285','B738','AUS-MEM'],
      ['14:30','SWA3530','B738','TUL-AUS'], ['14:35','SWA3572','B737','PSP-AUS'],
      ['15:05','SWA399','B738','AUS-OMA'], ['15:05','SWA399','B38M','AUS-OMA'],
      ['15:30','SWA4216','B737','AUS-TPA'], ['16:25','SWA2737','B737','AUS-BNA'],
      ['16:45','SWA1232','B737','STL-AUS'],
      // Dec 28 only. AUS listed a 738, the inbound ADS-B report a MAX 8.
      ['16:57','SWA8824','B38M','BDL-AUS'], ['16:57','SWA8824','B738','BDL-AUS']
    ]),
    ...winterLeg('ENY4162','E75L','DFW-MFE','14:34',['2026-12-28'],174),
    ...winterLeg('SWA873','B737','HOU-ELP','14:37',['2026-12-28','2026-12-29','2026-12-30'],283),
    ...winterLeg('DAL2259','BCS3','MCO-AUS','14:20'),
    ...winterLeg('SWA285','B738','AUS-BUR','19:17'),
    ...winterLeg('SWA285','B738','AUS-BUR','18:50',['2026-12-28','2026-12-29','2026-12-30','2027-01-03']),
    ...winterLeg('SWA381','B737','AUS-MDW','19:25',['2026-12-27','2026-12-28','2026-12-29','2027-01-03']),
    ...winterLeg('SWA381','B38M','AUS-MDW','19:25',['2026-12-30']),
    // The Dec 27 report showed a B738 still on the ground after the scheduled window.
    {ident:'SWA381',type:'B738',leg:'AUS-MDW',time:Date.parse('2026-12-27T19:25:00-06:00'),
      lastObserved:Date.parse('2026-12-27T20:34:12-06:00')},
    ...winterLeg('SWA459','B738','BNA-AUS','19:42'),
    ...winterLeg('SWA1314','B737','JAX-AUS','19:40',['2026-12-27','2026-12-29','2026-12-30']),
    {ident:'SWA1314',type:'B737',leg:'AUS-LAS',time:Date.parse('2026-12-27T20:15:00-06:00'),
      lastObserved:Date.parse('2026-12-27T20:57:00-06:00')},
    // The Dec 27 outbound AA596 left after the inbound with the same number.
    ...winterLeg('AAL596','A319','AUS-DFW','20:36'),
    // Both were still near 36R at 21:09 CT. Use the outbound observation
    // for WN2756 so the earlier Washington arrival keeps its own leg.
    ...winterLeg('SWA2756','B38M','AUS-SAN','21:09'),
    {ident:'AAY3215',type:'A320',leg:'AUS-PVU',time:Date.parse('2026-12-27T20:18:00-06:00'),
      lastObserved:Date.parse('2026-12-27T21:09:37-06:00')},
    ...winterLeg('DAL1491','A321','AUS-ATL','19:20'),
    ...winterLeg('SKW9915','CRJ7','AUS-ORD','20:00'),
    // Approximate crossing times near Austin, with onward true bearings.
    ...winterLeg('UAL2406','B39M','IAH-LAS','19:15',['2026-12-27'],297),
    ...winterLeg('SWA4274','B38M','TPA-PHX','19:30',['2026-12-27'],285)
  ]){
    if(!schedule.has(leg.ident)) schedule.set(leg.ident,[]);
    schedule.get(leg.ident).push(leg);
  }
  // Keep the carrier and any suffix. Padding is the only part of the
  // numeric flight number that may vary between feeds and a ticket.
  const flightKey=id=>id.toUpperCase().replace(/\s/g,'').replace(/^([A-Z]{3}|[A-Z0-9]{2})0+(?=\d)/,'$1');
  const pinKey='aus.pinnedFlight';
  let pinned;
  function pinnedFlight(){
    if(pinned!==undefined) return pinned;
    let requested=new URLSearchParams(location.search).get('pin');
    try { requested??=localStorage.getItem(pinKey); } catch {}
    const id=flightKey(requested||'');
    pinned=/^(?:[A-Z]{3}|[A-Z0-9]{2})\d{1,4}[A-Z]?$/.test(id)?id:'';
    if(pinned) try { localStorage.setItem(pinKey,pinned); } catch {}
    return pinned;
  }
  function unpin(){
    pinned='';
    try { localStorage.removeItem(pinKey); } catch {}
    const url=new URL(location.href);
    url.searchParams.delete('pin');
    history.replaceState(history.state,'',url);
  }
  function movement(row,plan){
    if(row.alt>18000) return;
    const prior=plan.plane?.prior;
    const recent=prior && row.at>prior.t && row.at-prior.t<300000;
    const ground=plan.ground??(row.alt==='ground');
    const outbound=plan.takeoff || (!ground && recent && prior.reportedGround);
    // A parked aircraft can change callsign to its departure while the
    // previous gate event is still active. A stand alone cannot identify it.
    const arrivalGate=row.boardGate && (!row.gateSource || row.from || row.inferredGate && !row.lastSeen);
    const inbound=plan.exit || plan.touchdown!=null || arrivalGate ||
      (ground ? recent && prior.reportedGround===false && !prior.departure :
        plan.base?.phase==='Final approach');
    if(inbound && outbound) return 'conflict';
    if(outbound) return 'departure';
    if(inbound) return 'arrival';
    // A landing remains an arrival when the next ground report comes in.
    // Never carry that inference over a gap, a new identity or a takeoff.
    const landed=plan.plane?.landedAt;
    if(ground && recent && row.at>=landed && row.at-landed<15*60000) return 'arrival';
  }
  function routeFor(row,plan={},partner,direction=movement(row,plan)){
    const data=AUS.routeData;
    if(row.to && row.gateSource && row.boardGate){
      const to=row.to, name=data?.cities[to];
      return {from:'AUS',to,board:true,codes:'AUS → '+to,cities:'Austin (AUS) → '+(name?name+' ('+to+')':to)};
    }
    if((row.inferredGate && row.from) || (row.boardGate && row.from && row.gateSource && direction==='arrival')){
      const from=row.from, name=data?.cities[from];
      return {from,to:'AUS',board:true,codes:from+' → AUS',cities:(name?name+' ('+from+')':from)+' → Austin (AUS)'};
    }
    if(!data) return;
    // Resolve at the recorded runway event, including while at a stand.
    // Preserve explicit board data and never apply replay estimates to live traffic.
    const recorded=archive?.leg(row);
    if(recorded && !row.boardLeg && !row.scheduleLeg && !row.boardOptions){
      direction=recorded.direction;
      row={...row,at:recorded.at,alt:'ground',scheduleLeg:recorded.scheduleLeg};
    }
    const ident=flightKey(row.ident);
    // The Dec 28 MAX 9 was observed taxiing at Austin, but AS1400's
    // published itinerary is Seattle–Cancún. Do not invent an AUS leg.
    if(ident==='ASA1400' && row.type==='B39M' && !row.boardLeg && !row.scheduleLeg &&
        !row.boardOptions && !row.boardGate && !partner?.airport &&
        row.at>=Date.parse('2026-12-28T14:30:00-06:00') &&
        row.at<Date.parse('2026-12-28T15:45:00-06:00') &&
        (row.alt==='ground' || (row.alt<=18000 && row.climb>=400))){
      return {from:'SEA',to:'CUN',itinerary:true,scheduled:true,codes:'SEA → CUN',
        cities:'Seattle (SEA) → Cancún (CUN)'};
    }
    // Some DFW–San Antonio traffic is already descending past Austin.
    // Require a known crossing, no competing local leg and a measured track.
    const lowerCrossing=row.alt>=12000 && row.knots>=260 && Number.isFinite(row.track) &&
      data.crossings[ident] && !data.legs[ident] && !schedule.has(ident) &&
      !row.boardLeg && !row.scheduleLeg && !row.boardOptions && !direction;
    const overflight=row.alt>18000 || !!lowerCrossing;
    const matches=(schedule.get(ident)||[]).filter(f=>(row.type===f.type || (f.type==='E75L' && row.type==='E75S')) &&
      overflight===(f.course!=null) && row.at>=f.time-60*60000 &&
      row.at<=(f.lastObserved??f.time)+60*60000 && (f.until==null || row.at<f.until));
    const localLeg=leg=>!overflight && /^(?:AUS-[A-Z]{3}|[A-Z]{3}-AUS)$/.test(leg||'') && leg!=='AUS-AUS';
    const boardLeg=localLeg(row.boardLeg);
    const scheduledLeg=!boardLeg && localLeg(row.scheduleLeg);
    let legs;
    if(boardLeg){
      legs=[row.boardLeg];
    }else if(scheduledLeg){
      legs=[row.scheduleLeg];
    }else if(overflight){
      const crossings=matches.length?matches.map(f=>[f.leg,f.course]):data.crossings[ident];
      // Older recordings have only a heading. Require a unique crossing,
      // cruise speed and a closer bearing match when track is unavailable.
      const headingOnly=row.track==null;
      const bearing=headingOnly?row.heading:row.track;
      if(!Number.isFinite(bearing) || !(row.knots>=220) ||
          (headingOnly && (crossings?.length!==1 || row.knots<300))) return;
      legs=crossings?.filter(([,course])=>
        Math.abs((bearing-course+540)%360-180)<=(headingOnly || lowerCrossing?20:35)).map(([leg])=>leg);
    }else{
      legs=matches.length?matches.map(f=>f.leg):data.legs[ident];
      // A dated SkyWest partner match can identify the other airport even
      // without a standing route. Paint alone never supplies an airport.
      const other=partner?.airport;
      if(!legs && ident.startsWith('SKW') && other && data.cities[other])
        legs=[other+'-AUS','AUS-'+other];
      if(Array.isArray(row.boardOptions)) legs=legs?.filter(leg=>row.boardOptions.includes(leg));
    }
    if(!Array.isArray(legs) || !legs.length) return;
    // Vertical speed can distinguish two known legs, but a passing
    // aircraft can climb or descend without using Austin at all.
    if(direction==='conflict') return;
    if(!overflight && row.alt!=='ground'){
      const rate=row.climb>=400?'departure':row.climb<=-400?'arrival':undefined;
      if(rate && direction && rate!==direction) return;
      direction=direction||rate;
    }
    const options=legs.map(leg=>leg.split('-')).filter(([from,to])=>
      (direction!=='departure' || from==='AUS') && (direction!=='arrival' || to==='AUS') &&
      (!partner?.airport || partner.airport===from || partner.airport===to));
    if(!options.length) return;
    const city=code=>data.cities[code]?data.cities[code]+' ('+code+')':code;
    const uncertain=options.length>1;
    if(uncertain){
      // Show the two possible local legs, never a made-up nonstop route
      // between the other cities. Crossings need a single course match.
      if(overflight || options.length!==2) return;
      const origin=options.find(([,to])=>to==='AUS')?.[0];
      const destination=options.find(([from])=>from==='AUS')?.[1];
      if(!origin || !destination) return;
      if(origin!==destination) return {uncertain,overflight,alternatives:true,
        codes:origin+' → AUS or AUS → '+destination,
        cities:'From '+city(origin)+' or to '+city(destination)};
    }
    const [from,to]=options[0];
    const arrow=uncertain?' ↔ ':' → ';
    return {from,to,uncertain,overflight,board:boardLeg,scheduled:scheduledLeg || !boardLeg && !!matches.length,codes:from+arrow+to,cities:city(from)+arrow+city(to)};
  }
  function gearTarget(pose,previous){
    // ADS-B has no gear switch. Keep the wheels down through rotation
    // and the initial climb. Once retracting, a noisy low altitude alone
    // cannot command another extension.
    if(pose.height===0) return 1;
    if(pose.phase==='Final approach') return pose.height<450?1:0;
    return pose.height<55 && previous!==0?1:0;
  }
  // Retain wheel contact across report refreshes. Opening a plane halfway
  // through its rollout must not play a second landing.
  function gearLoad(plane,pose,now){
    const last=plane.gearFrame;
    plane.gearFrame=now;
    if(last==null || now<last || now-last>1000){
      delete plane.wheelsDownAt;
      delete plane.wheelsUpAt;
    }else if(plane.pose.height>0 && !pose.height && pose.phase==='Landing roll'){
      plane.wheelsDownAt=now;
    }else if(!plane.pose.height && pose.height>0 && pose.speed>20){
      plane.wheelsUpAt=now;
    }
    if(pose.height)delete plane.wheelsDownAt;
    else delete plane.wheelsUpAt;
    return AUS.runwayGear(pose.height,plane.extension,
      plane.wheelsDownAt==null?Infinity:(now-plane.wheelsDownAt)/1000,
      plane.wheelsUpAt==null?Infinity:(now-plane.wheelsUpAt)/1000);
  }
  function position(plane,row,kit,source='adsb.lol',glide) {
    const [x,z]=row.inferredGate?[row.stand.pos[0],row.stand.pos[2]]:kit.fromLatLon(row.lat,row.lon);
    const ground=row.alt==='ground',reported=ground?0:Math.max(1,(row.alt-542)*0.3048);
    const landing=glide?.landingHeight(row,x,z,reported),height=landing??reported;
    const yaw=row.inferredGate?row.stand.rotY:(90-(row.heading??0))*Math.PI/180;
    const phase=row.inferredGate?'At Gate '+row.boardGate:ground?(row.knots<0.5?'Stopped on ground':row.knots>40?'Ground roll':'Taxiing'):
      landing===0?'Landing roll':landing!=null?'Final approach':row.climb>300?'Climbing':'Airborne';
    plane.pose={x,z,height,yaw,reportedGround:ground,t:row.at,speed:row.knots*0.514444,phase};
    plane.doing=phase;
    plane.group.position.set(x,height-plane.spec.ground,z);
    plane.group.rotation.y=yaw;
    plane.group.rotation.z=0;
    // A refreshed report is only an observation. The accepted motion
    // sample below drives the rig, including across feed changes.
    if(plane.extension==null || row.example || (ground && !plane.rig)){
      plane.gearTarget=plane.extension=gearTarget(plane.pose);
    }
    if(!plane.rig) plane.setGear(!!plane.extension);
    if(row.outbound && !row.outboundTo && (row.outboundCities || row.simulatedBoard) && Number.isFinite(row.outboundAt)){
      const next=routeFor({ident:row.outbound,type:row.type,at:row.outboundAt,alt:'ground',
        trackId:row.trackId,simulatedBoard:row.simulatedBoard,departureOnly:true,
        boardOptions:row.outboundCities?.map(c=>'AUS-'+c)}, {}, undefined, 'departure');
      if(next && !next.uncertain) row={...row,outboundTo:next.to,outboundEstimated:true};
    }
    // A newly selected plane can be shown before its motion plan is ready.
    const route=archive && routeFor(row,{},plane.partner);
    plane.flight={partner:plane.partner,substitute:plane.substitute,uid:'adsb-'+(row.trackId||row.ident),ident:row.ident,live:true,source,row,route};
  }
  // Board-only placements use the same doors and stand geometry as Explore.
  // Any nearby ground report wins, even without a registration or callsign match.
  function gateRows(data,kit){
    const candidates=[];
    // An aircraft that went quiet after parking stays until the Worker sees
    // it leave (worker/parked.mjs).
    // Match against the exact stop position for this model. A taxiway stop
    // or a position between stands must never create an aircraft.
    for(const row of data.recentParked||[]){
      const choice=model(row);
      if(!choice || !row.trackId || data.asOf-row.at>=(data.parkedHold||360000) ||
         candidates.some(e=>e.trackId===row.trackId || e.ident===row.ident || e.outbound===row.ident)) continue;
      const [x,z]=kit.fromLatLon(row.lat,row.lon);
      const pose={x,z,yaw:(90-(row.heading??0))*Math.PI/180};
      const hit=AUS.tracking.gateMatch({...choice,flight:{row},pose});
      if(!hit || hit.gate==='13' || (row.heading!=null && Math.cos(hit.yaw-pose.yaw)<0.88)) continue;
      if(candidates.some(e=>e.gate===hit.gate)) continue;
      const turn=data.stands?.find(e=>e.trackId===row.trackId && e.gate===hit.gate &&
        e.type===row.type && e.ident===row.ident);
      candidates.push({...turn,...row,gate:hit.gate,gateSource:'recent ADS-B',lastSeen:true});
    }
    // A confirmed parking position takes priority over a board assignment.
    for(const e of data.stands||[]){
      if(candidates.some(r=>r.gate===e.gate || (e.trackId && e.trackId===r.trackId) ||
          r.ident===e.ident || r.ident===e.outbound || r.outbound===e.ident)) continue;
      candidates.push(e);
    }
    if(!candidates.length) return [];
    const occupied=data.aircraft.filter(r=>r.alt==='ground').map(r=>kit.fromLatLon(r.lat,r.lon));
    const added=[];
    for(const e of candidates){
      const choice=model(e);
      if(!choice || choice.livery==='house' || (!e.from && !e.boardOptions?.length && !e.lastSeen &&
         !(replay && data.replay && e.simulatedBoard))) continue;
      const stand=AUS.computePark(window.FLEET,window.Aircraft,[{gate:e.gate,type:choice.type,livery:choice.livery}]).park[0];
      if(!stand) continue;
      const [x,,z]=stand.pos;
      if(e.lastSeen){
        const [a,b]=kit.fromLatLon(e.lat,e.lon);
        // The same reach as a live match, or closer when no heading confirms it.
        if(Math.hypot(a-x,b-z)>(e.heading==null?14:24)) continue;
      }
      if(occupied.some(([a,b])=>Math.hypot(a-x,b-z)<Math.max(38,stand.span*0.8))) continue;
      occupied.push([x,z]);
      added.push({...e,stand,inferredGate:true,boardGate:e.gate,alt:'ground',knots:0,heading:null});
    }
    return added;
  }
  // Keep the physical track separate from a flight number. A changed
  // carrier or equipment type requires a fresh livery and search entry.
  function reverseAmount(plane,pose,now,t,touchdown){
    if(pose.phase==='Landing roll' && pose.height===0){
      plane.touchdownAt ??= now-1000*Math.max(0,t-(touchdown??t));
    } else delete plane.touchdownAt;
    const amount=window.Aircraft.reversers.deployment(pose,(now-plane.touchdownAt)/1000);
    // Speed noise near stow or a late ground correction can briefly bring
    // the same rollout back above the deployment threshold.
    if(plane.reversing && !amount) plane.stowedAt=now;
    if(amount && now-plane.stowedAt<90000) return 0;
    plane.reversing=amount>0;
    return amount;
  }
  // During a position outage only, animate a confirmed gate departure or
  // an updated arrival estimate. Keep the same trajectory across board polls.
  // The board never supplies coordinates or modifies an ADS-B observation.
  function boardPaths(){
    let saved=new Map(), runway, ops;
    return function(data,now,atis){
      if(!data.gatesOnly || data.aircraft.length || !data.movements?.length){
        saved.clear();
        return [];
      }
      const north=(atis?.departures||[]).some(ref=>ref.startsWith('36'));
      if(!runway || (!saved.size && north!==runway.north)){
        runway=AUS.trafficRoute(AUS.field,north);
        ops=AUS.operations(runway);
      }
      const next=new Map(), rows=[], reserved=[], gates=new Set();
      const key=m=>[m.trackId,m.ident,m.gate,m.type,m.arrival,m.city].join('/');
      // Reserve existing paths first. Do not jump a moving aircraft onto
      // a new path just because another flight joined the board.
      const candidates=[...data.movements].sort((a,b)=>
        Number(saved.has(key(b)))-Number(saved.has(key(a))) || a.at-b.at);
      for(const event of candidates){
        const {trackId,ident,gate,arrival,at,city}=event;
        if(!trackId || !Number.isFinite(at) || Math.abs(now-at)>900000 ||
           gates.has(gate) || rows.some(r=>r.trackId===trackId || r.ident===ident) ||
           data.stands?.some(s=>s.trackId===trackId || s.gate===gate || s.ident===ident || s.outbound===ident)) continue;
        let job=saved.get(key(event));
        if(!job || Math.abs(job.at-at)>120000){
          const choice=model(event);
          if(!choice || choice.livery==='house') continue;
          const stand=AUS.computePark(window.FLEET,window.Aircraft,[{gate,type:choice.type,livery:choice.livery}]).park[0];
          if(!stand) continue;
          const path=arrival ? ops.arrival(stand) : AUS.departures.route(stand,runway);
          if(!path) continue;
          const start=at-(arrival?path.events.dock*1000:0);
          job={path,start,at};
        }
        const {path,start}=job, t=(now-start)/1000;
        if(t>=path.duration || t<0 || !ops.available(path,t,reserved)) continue;
        next.set(key(event),job);
        gates.add(gate);
        reserved.push({[arrival?'arrival':'departure']:{path,t}});
        rows.push({...event,boardPath:path,start,alt:'ground',gateSource:'AUS WebFIDS',
          boardLeg:arrival?city+'-AUS':'AUS-'+city});
      }
      saved=next;
      return rows;
    };
  }
  function roster(ctx){
    const estimates=boardPaths();
    const {kit,fleet,ui,build,release,draw}=ctx;
    const planes=new Map(), glide=AUS.glide?.(AUS.field);
    let plans=[],offset=0,atis=null,active=false,refresh;
    function estimatedEvent(p){
      if(!p.duration) return '';
      let label, seconds;
      if(p.takeoff && !p.takeoff.replay){
        label='Liftoff'; seconds=p.takeoff.liftoff;
      } else if(p.touchdown!=null && p.touchdown<=p.duration){
        label='Touchdown'; seconds=p.touchdown;
      } else if(p.stop){
        label='Taxi hold'; seconds=p.duration;
      } else return '';
      const when=p.row.at+seconds*1000;
      return {when,text:label+' ~'+time(when)};
    }
    function describe(p,now){
      p.event=estimatedEvent(p);
      const {plane,row}=p, flight=plane.flight;
      if(row.boardPath){
        flight.direction=row.arrival?'arrival':'departure';
        flight.route=routeFor(row,{},plane.partner,flight.direction);
        flight.location=(row.arrival?'To gate ':'From gate ')+row.gate+' · Estimated';
        return;
      }
      const direction=row.simulatedBoard && row.departureOnly || row.to && row.boardGate && row.gateSource?'departure':movement(row,p);
      if(direction!=='arrival' || row.alt!=='ground') delete plane.landedAt;
      else if(!plane.landedAt || row.at-plane.landedAt>=15*60000) plane.landedAt=row.at;
      flight.gate=p.gate;
      if(!archive || !flight.route) flight.route=routeFor(row,p,plane.partner,direction);
      const route=flight.route;
      flight.direction=route && !route.uncertain && !route.overflight && !route.itinerary
        ? (route.to==='AUS'?'arrival':'departure') : direction;
      if(flight.direction==='departure' && p.gate===row.boardGate && row.gateSource && p.gate)
        p.label='Gate '+p.gate+' · '+row.gateSource+' departure';
      const hint=!p.takeoff && !p.simulated && AUS.tracking.runwayHint(p,atis,now);
      flight.location=hosted && p.gate?'Gate '+p.gate:
        p.taxiway?'Taxiway '+p.taxiway+' · estimated':hint?hint+' · estimated':p.label;
    }
    function runways(report){
      const now=Date.now()+offset;
      let changed=false;
      // The initial aircraft list can arrive before the runway bulletin.
      // Recheck fresh rolls from the original observations, never from
      // interpolated positions. Leave all other animations uninterrupted.
      if(!atis && report && glide && !plans.some(p=>p.row.boardPath) && !ctx.reduced && !ctx.software &&
          plans.some(p=>!p.stand && p.row.heading!=null && (p.ground || p.base.height<=15))){
        const observations=plans.map(p=>({...p.plane,pose:p.base}));
        const previous=new Map([...planes].map(([id,plane])=>[id,plane.prior]));
        const updates=AUS.tracking.prepare(observations,now,false,glide,previous,report,refresh);
        for(const [i,p] of plans.entries()){
          if(p.buffered || p.takeoff || !updates[i].ground || !updates[i].takeoff) continue;
          plans[i]={...updates[i],plane:p.plane};
          changed=true;
        }
      }
      atis=report;
      for(const p of plans) describe(p,now);
      if(changed){ advance(); draw(); }
      if(plans.length) ui.updateReports();
    }
    function retire(id,plane,transfer=false){
      ui.retire(plane,transfer);
      release(plane.group,true);
      planes.delete(id);
      const index=ctx.aircraft?.indexOf(plane);
      if(index>=0) ctx.aircraft.splice(index,1);
    }
    function advance(now=Date.now()+offset){
      active=false;
      const moved=[];
      let expired=false;
      for(const p of plans){
        if(p.done) continue;
        const {plane,row}=p;
        // A plane first seen behind a replay enters the scene only once
        // the earlier aircraft has cleared the shared entrance.
        plane.group.visible=!(now<p.appearAt);
        if(!plane.group.visible){
          active=true;
          plane.flight.note='Waiting for departure replay to clear';
          continue;
        }
        const dt=Math.max(0,(now-(p.lastFrame??now))/1000);
        p.lastFrame=now;
        const age=Math.max(0,(now-(row.start??row.at))/1000);
        if(row.boardPath && !row.arrival && age>=p.duration){
          // The modeled climb has left the field. Never freeze it in midair.
          retire(row.trackId,plane);
          p.expired=expired=true;
          continue;
        }
        const t=Math.min(p.duration,age),pose=p.sample(t);
        moved.push(plane);
        const elapsed=t-(p.lastSample??t);
        p.lastSample=t;
        const pitch=pose.pitch||0;
        plane.gearTarget=gearTarget(pose,plane.gearTarget);
        if(row.boardPath && pose.extension!=null) plane.gearTarget=plane.extension=pose.extension;
        if(ctx.reduced || pose.height===0) plane.extension=plane.gearTarget;
        const change=plane.gearTarget-plane.extension;
        if(change) plane.extension+=Math.sign(change)*Math.min(Math.abs(change),dt/(change>0?9:6.5));
        const moving=pose.height===0 && p.duration>0;
        if(ctx.THREE && (change || moving || plane.extension>0 && (row.boardPath || pose.height<60)) && !plane.rig)
          plane.rig=window.Aircraft.gearRig(ctx.THREE,plane,ctx.software);
        const load=plane.rig && !ctx.reduced ? (pose.stroke!=null?pose:gearLoad(plane,pose,now)) : null;
        const stroke=load?.stroke??0;
        const direction=pose.phase==='Pushback' || p.course!=null && Math.cos(p.course-p.base.yaw)<0?-1:1;
        const travel=moving && elapsed>0?Math.hypot(pose.x-plane.pose.x,pose.z-plane.pose.z):0;
        const steer=plane.rig && window.Aircraft.taxiSteer(plane,pose.yaw-plane.pose.yaw,direction*travel,elapsed);
        const spin=pose.height>0 ? (pose.speed||0)*Math.min(dt,.25)*(load?.roll||0) : direction*travel*(load?.roll??1);
        plane.rig?.update(plane.extension,spin,steer,stroke,pitch,!pose.height && pitch<0.004);
        p.done=age>=p.duration && plane.extension===plane.gearTarget;
        if(p.done && !p.buffered && p.duration && (pose.phase==='Landing roll' || p.simulated || p.stop)){
          pose.phase=p.stop || pose.phase==='Landing roll'?'Estimated stop':'Awaiting report';
          pose.speed=0;
        }
        if((p.simulated || p.touchdown!=null) && pose.taxiway && pose.taxiway!==p.taxiway){
          p.taxiway=pose.taxiway;
          plane.flight.location='Taxiway '+pose.taxiway+' · estimated';
        }
        // A predicted taxiway turn is still taxiing until the jet crosses
        // onto the runway. Start the departure label and countdown together.
        const entering=p.takeoff && pose.phase==='Taxiing';
        if(p.takeoff){
          plane.flight.location=entering?'Taxiway '+pose.taxiway+' · estimated':
            pose.phase==='Climbing'?'Climb from '+p.takeoff.ref+' · estimated':p.label;
        }
        plane.flight.timing=!entering && p.event && now<p.event.when?p.event.text:'';
        // A refreshed report can resume a rollout already in progress. Keep
        // its first touchdown time so the doors never cycle open a second time.
        const reverse=window.Aircraft?.reversers;
        if(ctx.THREE && reverse){
          reverse.update(ctx.THREE,plane,reverseAmount(plane,pose,now,t,p.touchdown));
        }
        plane.doing=pose.phase;
        active ||= !p.done;
        const note=p===plane.previewPlan?
          (pose.phase==='Position held'?'Position held · Awaiting update':'Delayed live position'):entering?(p.takeoff.replay?'Estimated departure replay · Taxiing':'Estimated position · Simulated taxi'):p.takeoff?(p.done?'Estimate held':p.takeoff.replay?'Estimated departure replay':'Estimated departure')+
          ' · '+Math.round(pose.height/0.3048)+' ft above field':
          t>0 || p.joinEnd || pose.estimatedClimb?(p.done?'Estimate held':'Estimated position')+' · +'+Math.floor(t)+' s'+
          (pose.phase==='Climbing'?' · '+Math.round(pose.height/0.3048)+' ft above field':'')
          :p.correctedStop?'Estimated position · Mapped to taxiway':row.example?'Recorded position':'Reported position';
        const remaining=plane.flight.timing?Math.ceil((p.event.when-now)/1000):0;
        const countdown=remaining>0?' · '+plane.flight.timing+' (in '+remaining+' s)':'';
        plane.flight.note=row.boardPath?'Estimated movement from AUS board':row.lastSeen?'Occupancy inferred · Last seen parked':row.inferredGate?'Occupancy inferred · No ADS-B position':plane.flight.source==='Demo'?'Simulated movement':note+(p.simulated && !p.done?' · Simulated taxi':'')+countdown;
        plane.flight.projected=!!(p.duration || p.correctedStop);
        plane.flight.animating=!!p.duration && age<p.duration && !ctx.software && !ctx.reduced;
        plane.flight.estimatedDeparture=!!p.takeoff && !entering;
        plane.pose=pose;
        if(!ctx.reduced && !ctx.software && dt>0 && dt<1){
          const power=window.Aircraft?.exhaust?.thrust(plane);
          if(power>0) plane.spin?.(dt*(.25+.75*power));
        }
        // The model points along local +X. Yaw first, then lift the nose
        // about the main axle, keeping the tyres on the runway at touchdown.
        const {group,spec}=plane, main=spec.gear.at(-1);
        const y=pose.height+main.r-(spec.ground+main.r+stroke)*Math.cos(pitch)+(main.s-spec.origin)*Math.sin(pitch);
        group.position.set(pose.x,y,pose.z);
        group.rotation.order='YZX';
        group.rotation.x=pose.bank||0;
        group.rotation.y=pose.yaw;
        group.rotation.z=pitch;
      }
      if(expired){
        plans=plans.filter(p=>!p.expired);
        ui.updateReports();
        draw();
      }
      return moved;
    }
    function step(){
      return active ? advance() : [];
    }
    function apply(data,clockOffset=0,next){
      ctx.waiting?.(false,!!next);
      offset=clockOffset;
      refresh=data.nextRefresh;
      const now=Date.now()+offset;
      const inferred=gateRows(data,kit);
      const estimated=ctx.software || ctx.reduced ? [] : estimates(data,now,atis);
      const rows=new Map([...data.aircraft,...inferred,...estimated].map(r=>[r.trackId||r.ident,r]));
      ctx.dock?.(inferred.map(r=>r.stand));
      const handoffs=new Map();
      const previous=new Map();
      for(const [id,plane] of planes){
        const row=rows.get(id),old=plane.flight.row;
        const nextPartner=row?.ident.startsWith('SKW')?AUS.skyWestPartner(row,plane.type):undefined;
        if(row && row.ident===old.ident && row.type===old.type && !!row.boardPath===!!old.boardPath &&
            (row.at<old.at || (row.special===old.special && nextPartner?.brand===plane.partner?.brand && nextPartner?.number===plane.partner?.number))){
          if(row.at<old.at && !row.inferredGate && !row.boardPath) rows.set(id,old);
          else plane.partner=nextPartner;
          // A repeated report may arrive through the backup. Keep the
          // preceding ground observation for the same departure estimate.
          if(row.at>old.at) plane.prior={...plane.pose,renderedAt:now};
          previous.set(id,plane.prior||plane.pose);
          plane.lastDisplayed=plane.pose;
          continue;
        }
        // Rebuild the correct livery, retaining selection only for an explicit
        // track or a unique handoff from a previously inferred board flight.
        const replacement=row || [...rows.values()].find(r=>r.type===old.type &&
          (r.inferredGate || old.inferredGate) && (r.ident===old.ident || r.ident===old.outbound));
        if(replacement && replacement.type===old.type && !handoffs.has(replacement)){
          handoffs.set(replacement,{selected:ui.selectedGroup===plane.group,
            inbound:plane.inbound || (plane.flight.gate ? {ident:old.ident,gate:plane.flight.gate}:null)});
        }
        retire(id,plane,!!handoffs.get(replacement)?.selected);
      }
      for(const [id,row] of rows){
        let plane=planes.get(id);
        if(!plane){
          const choice=model(row);
          if(!choice) continue;
          plane={...build(choice),...choice,parked:null};
          fleet.add(plane.group);
          planes.set(id,plane);
          ctx.aircraft?.push(plane);
        }
        const handoff=handoffs.get(row);
        if(handoff?.inbound) plane.inbound=handoff.inbound;
        if(plane.flight?.gate && !row.inferredGate && (row.knots>=2.5 || row.alt!=='ground'))
          plane.inbound={ident:plane.flight.ident,gate:plane.flight.gate};
        if(row.boardPath){
          const pose=row.boardPath.sample((now-row.start)/1000);
          plane.pose=pose;
          plane.doing=pose.phase;
          plane.extension=plane.gearTarget=pose.extension??1;
          if(!plane.rig) plane.setGear(!!plane.extension);
          plane.group.position.set(pose.x,pose.height-plane.spec.ground,pose.z);
          plane.group.rotation.y=pose.yaw;
          plane.flight={partner:plane.partner,uid:'adsb-'+id,ident:row.ident,live:true,source:'Board',row};
        } else position(plane,row,kit,data.source,glide);
        plane.flight.taxiOut=!!(data.replay && !row.inferredGate && data.outbound?.includes(id));
        plane.flight.taxiIn=!!(data.replay && !row.inferredGate && data.inbound?.includes(id));
        if(ctx.THREE && !plane.rig) window.Aircraft.wheelFaces(ctx.THREE,plane,plane.extension,ctx.software);
        plane.flight.inbound=plane.inbound;
        if(!previous.has(id)) ui.arrive(plane);
      }
      if(AUS.tracking){
        const observed=estimated.length?[...planes.values()].filter(p=>!p.flight.row.boardPath):planes.values();
        plans=AUS.tracking.prepare(observed,now,ctx.reduced || ctx.software,glide,previous,atis,refresh);
        if(next && !ctx.reduced && !ctx.software){
          const fixes=new Map(next.aircraft.map(r=>[r.trackId||r.ident,r]));
          plans=plans.map(p=>{
            const key=p.row.trackId||p.row.ident;
            return AUS.movement.connect(p,fixes.get(key),data.fetched,next.fetched,kit,glide,p.plane.lastDisplayed??previous.get(key));
          });
        }
        for(const row of estimated){
          const plane=planes.get(row.trackId);
          if(plane) plans.push({plane,row,sample:row.boardPath.sample,duration:row.boardPath.duration});
        }
        for(const p of plans) describe(p,now);
        advance();
      }
      ui.updateReports(data);
      for(const [row,handoff] of handoffs) if(handoff.selected) ui.select('adsb-'+(row.trackId||row.ident),{snap:true});
      draw();
      return planes.size;
    }
    const receive=AUS.movement && !ctx.reduced && !ctx.software ?
      AUS.movement.queue(apply,()=>ctx.waiting?.(true)) : apply;
    // Only the private combined feed calls this path. Reuse the actual
    // roster, geometry, camera targets and animation pipeline.
    let nextReport=0,parked=[],lastDock=0;
    function present(frame,rows,board,now){
      const visible=new Map(),data={source:privateView?'FlyItalyADSB / FAA':'FlyItalyADSB',asOf:now,aircraft:[],stands:board.stands||[]};
      for(const [id,pose] of frame){
        const raw=rows.get(id);
        if(!raw?.type)continue;
        const row={...raw,trackId:id,interpolated:true,boardGate:pose.gate,boardAdvisory:pose.boardAdvisory,at:now,knots:pose.speed/.514444,
          alt:pose.height>0?pose.height/.3048+542:'ground'};
        if(pose.displayTicket)row.displayTicket=pose.displayTicket;
        if(pose.market)Object.assign(row,{ident:pose.ident,type:pose.type,market:pose.market,partnerNumber:pose.partnerNumber});
        visible.set(id,{row,pose});
        data.aircraft.push(row);
      }
      const active=new Set(data.aircraft.flatMap(r=>[r.ident,r.market].filter(Boolean)));
      const occupied=s=>visible.has(s.liveTrack)||active.has(s.ident)||active.has(s.outbound);
      if(now>=lastDock){
        data.stands=data.stands.filter(s=>!occupied(s));
        parked=gateRows(data,kit);
        ctx.dock?.(parked.map(r=>r.stand));
        lastDock=now+2000;
      }
      for(const row of parked){
        const id='stand-'+row.boardGate;
        if(!occupied(row))
          visible.set(id,{row:{...row,trackId:id,at:now,
            boardAdvisory:{from:row.from,to:'AUS',gate:row.boardGate}}});
      }
      plans=[];
      let changed=false;
      for(const [id,plane] of planes){
        const r=visible.get(id)?.row;
        if(!r||r.ident!==plane.flight.row.ident||r.type!==plane.flight.row.type){
          retire(id,plane);changed=true;
        }
      }
      for(const [id,{row,pose}] of visible){
        let plane=planes.get(id);
        if(!plane){
          const choice=model(row);
          if(!choice)continue;
          plane={...build(choice),...choice,parked:null};
          fleet.add(plane.group);planes.set(id,plane);ctx.aircraft?.push(plane);
          position(plane,row,kit,row.inferredGate?'AUS board':data.source,glide);
          if(ctx.THREE&&!plane.rig)window.Aircraft.wheelFaces(ctx.THREE,plane,plane.extension,ctx.software);
          ui.arrive(plane);changed=true;
        }
        const flight=plane.flight;
        flight.row=row;
        flight.gate=row.inferredGate?row.boardGate:null;
        flight.direction=pose?.dir==='D'?'departure':pose?.dir==='A'||row.inferredGate?'arrival':undefined;
        if(plane.partner?.airport && !flight.route && !row.boardAdvisory)
          flight.route=routeFor(row,{},plane.partner,flight.direction);
        flight.location=row.inferredGate?'Gate '+row.boardGate:pose.runway?'Runway '+pose.runway:pose.phase;
        if(!pose){plane.doing='At gate';flight.note='AUS board';continue}
        const plan=plane.previewPlan??={plane,row:{...row,start:now},duration:86400,buffered:true};
        plan.sample=()=>pose;
        plans.push(plan);
      }
      const moved=advance(now);
      if(changed||now>=nextReport){
        ui.updateReports(data);nextReport=now+1000;
        if(changed)draw();
      }
      return moved;
    }
    return {apply:receive,segment:apply,step,runways,present};
  }
  function startReplay(ctx,$){
    const hint=$('.ui-hint'), label=$('[data-reported]');
    const badge=$('[data-delayed]');
    if(badge){
      badge.hidden=false;
      badge.textContent='Replay · Dec 27';
      badge.setAttribute('aria-label','About the December 27 replay');
    }
    credit($('[data-feed-credit]'),'adsb.lol');
    for(const sel of ['[data-weather-source]','[data-runways]','[data-faa]']){
      const line=$(sel)?.closest('p');
      if(line) line.hidden=true;
    }
    if(!archive){
      label.textContent=hint.textContent='Recording unavailable · Reload to retry';
      ctx.ui.notice?.('The December 27 recording could not load. Reload to retry.');
      return {};
    }
    const {segment,step}=roster(ctx);
    let previous, timer;
    function update(){
      clearTimeout(timer);
      if(document.hidden) return;
      const {index,time:at,report,next,offset,wait}=archive.sample(Date.now());
      // Do not carry a prior day's pose, camera attachment or reverser
      // state into a new day or across a long background suspension.
      if(previous!=null && (index<previous || index>previous+1)) segment({aircraft:[]},offset);
      if(index!==previous){
        segment(report,offset,next);
        previous=index;
      }
      label.textContent='Dec 27, 2026 · '+time(at);
      hint.textContent='Recorded flights · '+time(at);
      timer=setTimeout(update,Math.min(wait,1000-at%1000));
    }
    document.addEventListener('visibilitychange',update);
    update();
    return {step};
  }
  function start(ctx) {
    const $=selector=>document.querySelector('#ui '+selector);
    if(preview){
      if(replay){
        const feed=startReplay(ctx,$);
        combined.then(m=>m.recover());
        return feed;
      }
      const {present}=roster(ctx);
      let step=()=>[];
      combined.then(m=>{step=m.start(ctx,present,$)}).catch(()=>{
        sessionStorage.setItem('grounds-fallback','1');location.reload();
      });
      return {step:()=>step()};
    }
    if(replay) return startReplay(ctx,$);
    poll('weather',600,r=>{
      const source=$('[data-weather-source]');
      source.textContent=r.source;
      source.href=r.source==='National Weather Service'?'https://www.weather.gov/wrh/timeseries?site=KAUS':'https://aviationweather.gov/data/metar/?id=KAUS';
      $('[data-metar]').textContent=conditions(r);
      ctx.weather(r);
    },()=>{
      $('[data-metar]').textContent='Weather unavailable';
      ctx.weather(null);
    });
    const banner=$('.ui-advisory');
    poll('status',300,r=>{
      const text=r.austin.map(advisory).join(' • ');
      $('[data-faa]').textContent=(text||'No active AUS advisories')+' · '+time(r.asOf);
      banner.textContent=text?'FAA · '+text+' · '+time(r.asOf):'';
      banner.hidden=!text;
    },()=>{
      banner.hidden=true;
      $('[data-faa]').textContent='FAA status unavailable';
    });
    const notice=(...args)=>ctx.ui?.notice?.(...args);
    const simulation=hosted?[]:['See simulated flights',()=>{ const u=new URL(location.href); u.searchParams.set('flights','explore'); location.assign(u); }];
    if(!ctx.live){
      if(ctx.initial){
        const showRetry=(due,keyRefused)=>{
          const label=$('[data-next-live]');
          if(label) label.textContent='Live positions unavailable · '+(keyRefused?'Access key refused · ':'')+'Retry '+time(due);
        };
        showRetry(ctx.initial.due,ctx.initial.keyRefused);
        // Parked models and bridges belong to the simulation, and must never
        // overlap an observed aircraft, so going live takes a fresh page.
        const watch=poll('traffic',180,data=>{
          watch.stop();   // the offer stands, and asking again would spend the shared quota
          const label=$('[data-next-live]');
          if(label) label.textContent=data.gatesOnly?'Gate information is available':'Live positions are available';
          if(hosted) return location.reload();
          notice('Live flights are available again.','Show live flights',()=>location.reload());
        },(_,__,due,keyRefused)=>showRetry(due,keyRefused),ctx.initial);
      }
      return;
    }
    const waiting=$('[data-waiting]');
    const {apply,step,runways}=roster({...ctx,waiting:(on,ready)=>{
      if(waiting) waiting.hidden=!on;
      const back=$('.film-preview button');
      if(back) back.textContent=ready?'Live view ready · Return':'Return to airport';
    }});
    const runwayLabel=$('[data-runways]');
    if(AUS.tracking) poll('atis',600,(r,offset)=>{
      if(!Array.isArray(r.arrivals) || !Array.isArray(r.departures) || !Number.isFinite(r.asOf)
          || Date.now()+offset-r.asOf>5400000){
        runways(null);
        runwayLabel.textContent='Runway information unavailable';
        return;
      }
      runways(r);
      runwayLabel.textContent=[r.arrivals.length?'Arrivals '+r.arrivals.join(', '):'',
        r.departures.length?'Departures '+r.departures.join(', '):'',
        !r.arrivals.length && !r.departures.length?'Runways unconfirmed':'',time(r.asOf)].filter(Boolean).join(' · ');
    },()=>{
      runways(null);
      runwayLabel.textContent='Runway information unavailable';
    });
    const label=$('[data-reported]');
    const byline=$('[data-feed-credit]');
    let gatesOnly;
    function unavailable(on,source){
      const delayed=$('[data-delayed]');
      if(delayed) delayed.hidden=on || last?.gatesOnly || !last?.buffered;
      byline.hidden=on;
      if(on && waiting) waiting.hidden=true;
      if(!on) credit(byline,source);
      $('[data-no-feed]').hidden=!on;
      $('[data-moving]').hidden=on;
      $('.ui-hint').textContent=on?(hosted?'Positions unavailable · Retrying':'Positions unavailable · Select Explore for simulation'):ctx.gliding?.()?'Live ADS-B · Estimated motion and times':
        'Live positions · Updates every '+(source==='AvioADSB'?'15 min':'few minutes');
    }
    let sample=false,online=false;
    const example=$('[data-sample]');
    if(example) example.onclick=async()=>{
      example.disabled=true;
      try{
        const r=await fetch('traffic-sample.json',{signal:AbortSignal.timeout(6000)});
        if(!r.ok) throw Error('Recorded sample unavailable');
        const data=await r.json();
        if(online) return;
        for(const row of data.aircraft) row.example=true;
        apply(data);
        sample=true;
        unavailable(false,data.source);
        label.textContent='Recorded · '+date(data.asOf);
        $('[data-moving]').textContent='Recorded sample · Live feed offline';
        $('.ui-hint').textContent='Recorded aircraft · '+date(data.asOf);
      }catch{example.textContent='Retry recorded sample';}
      finally{example.disabled=false;}
    };
    // An outage keeps the last positions, with their time, and lets go of them after half an hour.
    let last=null, warn, drop;
    function gone(){
      gatesOnly?.remove();
      last=null;
      label.textContent='Live positions unavailable';
      apply({aircraft:[]});
      unavailable(true);
      notice('Live positions are not available right now.',...simulation);
    }
    poll('traffic',180,(data,offset)=>{
      clearTimeout(warn);
      clearTimeout(drop);
      warn=drop=null;
      if(sample) apply({aircraft:[]});
      const count=apply(data,offset);
      online=true;
      sample=false;
      last={count,at:data.asOf,gatesOnly:data.gatesOnly,
        buffered:!ctx.reduced && !ctx.software && !data.preview && data.nextRefresh-data.fetched===25000};
      $('[data-moving]').textContent=ctx.gliding?.()?'Live ADS-B · Estimated motion':'ADS-B · Positions only';
      unavailable(false,data.source);
      const demo=data.preview==='demo', board=demo || data.boardSource || data.stands?.length;
      const mode=$('.ui-mode');
      if(mode?.selectedOptions?.length) mode.selectedOptions[0].textContent=demo?'Gate demo':board?'Gate view':mode.value==='reports'?'ADS-B only':'Auto · Live';
      if(data.gatesOnly){
        const modeled=ctx.ui.items?.some(it=>it.flight?.row?.boardPath);
        if(hosted && !gatesOnly?.isConnected){
          gatesOnly=document.createElement('strong');
          gatesOnly.className='traffic-status';
          gatesOnly.setAttribute('role','status');
          // The one bar has no space for it, so there the header says it.
          ($('.ui-source')||$('.ui-field')).append(gatesOnly);
        }
        if(gatesOnly) gatesOnly.textContent=modeled?'Live board':'Gates only';
        $('[data-moving]').textContent=modeled?'AUS board · Estimated motion':'Parked aircraft';
        $('.ui-hint').textContent=modeled?'Current AUS board · Movement estimated':'Gate estimates from AUS · Live positions unavailable';
        label.textContent=count+(modeled?' aircraft':' parked')+' · Board updated '+time(data.asOf)+'\nNext check '+time(data.nextRefresh);
        notice(count?null:'No recent arrivals could be matched to a gate.');
        return;
      }
      gatesOnly?.remove();
      if(board){
        $('[data-moving]').textContent=demo?'Simulated turnaround':data.preview==='offline'?'AUS WebFIDS · Positions offline':'ADS-B + AUS WebFIDS';
        $('.ui-hint').textContent=demo?'Turnaround demo · Sample data':data.preview==='offline'?'Local board · ADS-B unavailable':
          'Board gates inferred · Motion estimated';
      }else if(data.preview==='traffic'){
        $('.ui-hint').textContent='ADS-B only · Board unavailable';
      }
      const interval=Math.round((data.nextRefresh-data.fetched)/1000);
      const cadence=interval>0?' · '+(interval%60===0?interval/60+' min':interval+' s'):'';
      label.textContent=count+' aircraft · '+time(data.asOf)+'\nNext check '+time(data.nextRefresh)+cadence+
        (data.keyRefused?' · Access key refused · '+(data.source==='AvioADSB'?'Using backup':'Using anonymous access'):'');
      if(count) notice(null);
      else notice('No airline flights are being reported near Austin right now.',...simulation);
    },(retry,limited,due,keyRefused)=>{
      online=false;
      if(waiting) waiting.hidden=true;
      const delayed=$('[data-delayed]');
      if(delayed) delayed.hidden=true;
      if(sample) return;
      if(last){
        ctx.ui.updateReports({paused:true});
        const at=time(last.at);
        label.textContent=last.count+' aircraft · Last report '+at+(keyRefused?' · Access key refused':'');
        $('[data-moving]').textContent=last.gatesOnly?'Last known gates':'Last reported near AUS';
        $('.ui-hint').textContent='Live updates are paused · Last report '+at;
        // Give a transient outage three minutes. Reload into a separate
        // scene so reported aircraft can never mix with the simulated fleet.
        if(hosted){
          warn??=setTimeout(()=>{
            if(navigator.onLine && !document.hidden) location.reload();
            else warn=null;
          },180000);
        } else warn??=setTimeout(()=>notice('Live updates have stopped. These positions use data last reported at '+at+'.',...simulation),180000);
        drop??=setTimeout(gone,1800000);
        return;
      }
      apply({aircraft:[]});
      unavailable(true);
      label.textContent=keyRefused?'Access key refused · Retry after '+time(due):limited && retry>0?'Quota reached · Retry after '+time(Date.now()+retry*1000)
        :retry>1800?'Live positions unavailable':'Checking again automatically';
    },ctx.initial);
    return {step};
  }
  // Shared by the startup report, the 3D flight card and simulated traffic.
  const speedKey='aus.flightSpeedUnit';
  const factors={mph:1852/1609.344,'km/h':1.852,kt:1};
  let unit='mph';
  try {
    const saved=localStorage.getItem(speedKey);
    if(Object.hasOwn(factors,saved)) unit=saved;
  } catch {} // Private browsing can disable storage.
  function formatSpeed(knots,units=unit){
    return Math.round(knots*factors[units])+' '+units;
  }
  function renderSpeed(node,knots,altitude,prefix=''){
    if(!node.speedParts){
      node.innerHTML='<span></span><button type="button" class="ui-speed" aria-expanded="false"><span></span> <span aria-hidden="true">ⓘ</span></button><span></span>'+
        '<span class="ui-speed-info" hidden><strong>Ground speed</strong><span></span>Ground speed measures how fast the plane moves over the ground. Pilots use knots (kt). One knot is one nautical mile per hour.</span>';
      const [lead,button,alt,info]=node.children;
      node.speedParts={lead,button,alt,info};
      button.addEventListener('click',()=>{
        info.hidden=!info.hidden;
        button.setAttribute('aria-expanded',String(!info.hidden));
        if(!info.hidden) updateConversions(info,node.knots);
      });
    }
    const {lead,button,alt,info}=node.speedParts;
    node.knots=knots;
    const value=formatSpeed(knots);
    if(button.firstElementChild.textContent!==value){
      button.firstElementChild.textContent=value;
      button.setAttribute('aria-label',value+' — Ground speed and unit conversions');
    }
    if(lead.textContent!==prefix) lead.textContent=prefix;
    if(alt.textContent!==' · '+altitude) alt.textContent=' · '+altitude;
    if(!info.hidden) updateConversions(info,knots);
  }
  function updateConversions(info,knots){
    const values=Object.keys(factors).map(u=>formatSpeed(knots,u)).join(' · ');
    if(info.lastElementChild.textContent!==values) info.lastElementChild.textContent=values;
  }
  AUS.speed={
    get unit(){return unit;},
    setUnit(next){
      if(!Object.hasOwn(factors,next)) return;
      unit=next;
      try { localStorage.setItem(speedKey,unit); } catch {}
    },
    format:formatSpeed,
    render:renderSpeed
  };
  const liveStatus='<b><i></i><span></span></b><p data-telemetry></p><p data-observation></p><p>Gate unconfirmed</p><p data-card-credit></p>';
  function showReport(card,row,source){
    card.querySelector('.status b span').textContent=row.ident;
    credit(card.querySelector('[data-card-credit]'),source);
    renderSpeed(card.querySelector('[data-telemetry]'),row.knots,
      row.alt==='ground'?'On the ground':row.alt.toLocaleString('en-US')+(row.seaLevel?' ft':' ft pressure altitude'));
    card.querySelector('[data-observation]').textContent=(row.example?'Recorded '+date(row.at):'Observed '+time(row.at))+
      (row.heading==null?' · Heading unknown':'');
  }
  // Flight observations can be searched while WebGL initializes. Transfer the
  // same card and input to the scene when the matching aircraft are attached.
  function flightControls(data){
    const root=document.createElement('div');
    root.id='ui';
    root.style.zIndex='6';
    root.innerHTML='<div class="ui-search"><div class="ui-field frost"><input type="search" aria-label="Find a flight" placeholder="Find a flight by callsign" autocomplete="off" spellcheck="false"></div><div class="ui-hint"></div><div class="ui-results frost" role="listbox"></div></div>'+
      '<section class="ui-card frost" aria-live="polite"><div class="body"><div class="top"><em>Reported near AUS</em><button class="x" aria-label="Close">×</button></div><h2></h2><div class="status">'+liveStatus+'</div></div></section>';
    const search=root.querySelector('.ui-search'),input=root.querySelector('input');
    const results=root.querySelector('.ui-results'),card=root.querySelector('.ui-card');
    root.querySelector('.ui-hint').textContent=data.aircraft.length+' aircraft · '+time(data.asOf);
    let selected,active=0;
    function choose(row){
      selected=row;
      search.classList.remove('open');
      input.value='';
      input.blur();
      document.body.classList.toggle('has-card',!!row);
      if(row){
        card.querySelector('h2').textContent=row.type;
        showReport(card,row,data.source);
      }
    }
    function list(){
      const term=input.value.toUpperCase().replace(/\s/g,'');
      results.replaceChildren();
      active=0;
      for(const row of data.aircraft){
        if(!row.ident.includes(term)) continue;
        const button=document.createElement('button');
        button.className='ui-row'+(results.childElementCount?'':' active');
        button.textContent=row.ident+' · '+row.type;
        button.setAttribute('role','option');
        button.onmousedown=e=>e.preventDefault();
        button.onclick=()=>choose(row);
        results.append(button);
      }
      search.classList.toggle('open',!!results.childElementCount);
    }
    input.oninput=input.onfocus=list;
    input.onblur=()=>setTimeout(()=>search.classList.remove('open'),120);
    input.onkeydown=e=>{
      const rows=results.children;
      if(e.key==='Escape') input.blur();
      if(!rows.length)return;
      if(e.key==='Enter') rows[active].click();
      if(e.key==='ArrowDown'||e.key==='ArrowUp'){
        e.preventDefault();
        rows[active].classList.remove('active');
        active=(active+(e.key==='ArrowDown'?1:-1)+rows.length)%rows.length;
        rows[active].classList.add('active');
        rows[active].scrollIntoView({block:'nearest'});
      }
    };
    card.querySelector('.x').onclick=()=>choose(null);
    document.body.append(root);
    return function attach(target){
      const focused=document.activeElement===input;
      input.oninput=input.onfocus=input.onblur=input.onkeydown=null;
      const next=target.querySelector('.ui-search input');
      input.placeholder=next.placeholder;
      input.setAttribute('aria-label',next.getAttribute('aria-label'));
      next.replaceWith(input);
      target.querySelector('.ui-card').replaceWith(card);
      root.remove();
      return {focused,ident:selected?.ident,trackId:selected?.trackId};
    };
  }
  AUS.live={hosted,gateRows,flightKey,pinnedFlight,unpin,flightControls,liveStatus,showReport,boardPaths,automatic,firstReport,start,model,position,routeFor,conditions,advisory,time,date,credit};
  Object.assign(AUS.live,{reverseAmount,gearTarget,gearLoad});
  AUS.live.replay=replay;
  // The homepage's short list of flights, from the same source as the Flights panel but without the 3D airport.
  // It leaves out flights that have gone, and a replayed day lists only those with an aircraft to open.
  AUS.live.flightsHere=async(update,error)=>{
    if(replay) archive??=await AUS.replay.load();
    return AUS.live.watchBoard(data=>{
      const here=replay && archive.present(Date.now());
      const list=(rows,arrival)=>rows.filter(e=>!['Canceled','Diverted','Departed'].includes(e.status) && (!here || here.has(e.number))).map(e=>{
        const route=e.city?null:routeFor({ident:e.number},{},undefined,arrival?'arrival':'departure');
        const code=route && (arrival?route.from:route.to);
        return {...e,city:e.city||(code && code!=='AUS'?AUS.routeData?.cities[code]||code:'')};
      });
      update({replay,updated:data.updated,arrivals:list(data.arrivals,true),departures:list(data.departures,false)});
    },error);
  };
  const REGIONAL={SKW:'OO',ENY:'MQ',JIA:'OH',EDV:'9E',ASH:'YV'};
  const OPERATOR={OO:'SkyWest',MQ:'Envoy Air',OH:'PSA',YV:'Mesa','9E':'Endeavor Air'};
  // What the visitor's ticket calls a flight: Delta 2749, and not DAL2749.
  AUS.live.flightName=number=>{
    const id=flightKey(String(number)), airlines=Object.values(window.AUS_PASSENGER_AIRLINES||{});
    const cut=/^[A-Z]{3}\d/.test(id)?3:2, prefix=id.slice(0,cut), digits=id.slice(cut);
    const carrier=airlines.find(a=>prefix===(cut===3?a.icao:a.iata));
    const iata=carrier?.iata || REGIONAL[prefix] || (cut===2?prefix:'');
    const brand=carrier?.name.replace(/^(?!British).*/,name=>name.replace(/ (Royal Dutch )?(Airlines|Air Lines|Airways|Air)$/,'')) || OPERATOR[iata];
    return {name:brand?brand+' '+digits:id, number:iata?iata+digits:id, ident:carrier?carrier.icao+digits:id, airline:carrier?.name||brand||'', color:carrier?.color||'#8a8186'};
  };
  function replayFlight(row,arrival){
    // Resolve the original observation, even if the board shows it next day.
    const prefix=row.ident.slice(0,3);
    const partner=prefix==='SKW' && row.type ? AUS.skyWestPartner(row,mappedType(row.type)||row.type.toLowerCase()) : undefined;
    const leg=routeFor(row,{},partner,arrival?'arrival':'departure');
    const code=!leg?.uncertain && (arrival ? leg?.to==='AUS' : leg?.from==='AUS') ? (arrival?leg.from:leg.to) : undefined;
    const carrier=Object.values(window.AUS_PASSENGER_AIRLINES).find(a=>a.icao===prefix);
    const iata=carrier?.iata || REGIONAL[prefix];
    const number=partner?.number || (iata?iata+row.ident.slice(3):row.ident);
    return {number,code,city:code || 'Pending'};
  }
  // Everything the Flights panel and its search need about each flight, for the next twelve hours. The live board
  // reaches as far ahead as the airport publishes. `ident` is what the aircraft reports, `number` what the ticket says.
  // The live board lists SWA353 as WN353, so its `ident` is worked out from the airline.
  AUS.live.watchFlights=(update,error)=>AUS.live.watchBoard((data,shift)=>{
    const list=(rows,arrival)=>rows.map(e=>{
      // Match the recorded track at its original time, even when a flight number is reused.
      const own=replay && e.type ? replayFlight({trackId:e.trackId,ident:e.number,at:e.seen,alt:'ground',type:e.type},arrival) : null;
      const route=e.code||own?.code ? null : routeFor({ident:e.number,at:e.seen??e.at},{},undefined,arrival?'arrival':'departure');
      const found=e.code || own?.code || (route && !route.uncertain && (arrival?route.from:route.to)) || '', code=found==='AUS'?'':found;
      const name=AUS.live.flightName(own?.number||e.number);
      // The estimate and gate can change together. Keep the originally scheduled
      // leg selected, including when a delay moves it past midnight.
      const leg=e.trackId || e.scheduledAt || (arrival?'from-':'to-')+code;
      return {...name, key:(arrival?'a-':'d-')+e.number+'-'+leg, arrival, ident:replay?e.number:name.ident, code,
        city:AUS.routeData?.cities[code] || e.city || code, gate:e.gate||'', at:e.at, scheduledAt:e.scheduledAt, status:e.status, trackId:e.trackId};
    });
    const flights=[...list(data.arrivals||[],true),...list(data.departures||[],false)].sort((a,b)=>a.at-b.at);
    // Older boards may omit scheduledAt. Don't conflate repeated flight numbers.
    const seen=new Set(), repeated=new Set();
    for(const f of flights) { if(seen.has(f.key)) repeated.add(f.key); seen.add(f.key); }
    for(const f of flights) if(repeated.has(f.key)) f.key+='-'+f.at;
    update({asOf:data.asOf??Date.now(),updated:data.updated,flights},shift);
  },error,false,12*3600000,3600000);
  AUS.live.watchTerminal=(update,error)=>AUS.live.watchBoard(update,error,true);
  AUS.live.watchBoard=(update,error,terminal=false,ahead,behind)=>{
    if(preview&&!replay){
      let stopped=false,stop;
      combined.then(m=>{if(!stopped)stop=m.subscribe(update)}).catch(error);
      return {stop(){stopped=true;stop?.()}};
    }
    if(!replay) return poll('fids',60,update,error);
    let timer,stopped=false;
    const refresh=()=>{
      clearTimeout(timer);
      if(stopped || document.hidden) return;
      const now=Date.now();
      let wait=25000;
      if(!archive) error?.();
      else {
        const report=terminal ? archive.terminalBoard(now,replayFlight) : archive.board(now,ahead,behind);
        update(report,report.asOf-now);
        if(terminal) wait=Math.min(wait,report.nextChange-report.asOf);
      }
      if(!stopped) timer=setTimeout(refresh,wait);
    };
    document.addEventListener('visibilitychange',refresh);
    timer=setTimeout(refresh,0);
    return {stop(){stopped=true;clearTimeout(timer);document.removeEventListener('visibilitychange',refresh);}};
  };
})();

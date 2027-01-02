// Live display movement. Seconds on a shared UTC axis,
// x east and z south in metres. A gate or clearance never generates a fix.
const distance=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z);
const angle=x=>Math.atan2(Math.sin(x),Math.cos(x));
export const callsign=s=>(s||'').trim().toUpperCase().replace(/^([A-Z]{3})0+(?=\d)/,'$1');
// Use the same marketed partners as worker/webfids. Numeric suffixes
// alone are not evidence of a scheduled service.
const tickets={AAL:'AA',ASA:'AS',DAL:'DL',UAL:'UA'};
const partners={ASH:['UAL'],SKW:Object.keys(tickets),ENY:['AAL'],JIA:['AAL'],PDT:['AAL'],
  EDV:['DAL'],QXE:['ASA'],RPA:['AAL','DAL','UAL']};
export function regionalMatch(operating,marketed){
  return !!partners[operating.slice(0,3)]?.includes(marketed.slice(0,3)) &&
    /^\d{1,4}$/.test(operating.slice(3)) && operating.slice(3)===marketed.slice(3);
}
function compatibleType(operator,type,equipment){
  if(type==='E195' && ['SKW','ENY'].includes(operator) && equipment==='E75L')return equipment;
  return type===equipment || (type==='E75S' && equipment==='E75L') ? type : null;
}
const unique=items=>items.length===1?items[0]:null;
const maxGroundHold=12; // seconds, one normal live playback window
// A sparse taxi segment must agree with the reported speeds and direction.
// Check the full chord at metre spacing. Never cut across a grass island.
function pavedLine(glide,a,b){
  if(!glide?.paved)return false;
  const n=Math.max(1,Math.ceil(distance(a,b)));
  for(let i=0;i<=n;i++)if(!glide.paved(a.x+(b.x-a.x)*i/n,a.z+(b.z-a.z)*i/n))return false;
  return true;
}
// Some ramp fixes include nose heading but no ground track. Require a
// measured displacement in the same direction (opposite for pushback).
function headingAgrees(a,b,fix){
  if(!Number.isFinite(fix.heading)||distance(a,b)<2)return false;
  const course=Math.atan2(b.x-a.x,a.z-b.z);
  const cos=Math.cos(course-fix.heading*Math.PI/180);
  return cos>.975 || (fix.knots<=5&&cos<-.975);
}
function aligned(a,b,c){
  const u=velocity(a,b),v=velocity(b,c),s=Math.hypot(u.vx,u.vz),t=Math.hypot(v.vx,v.vz);
  return s>.5&&t>.5&&u.vx*v.vx+u.vz*v.vz>.98*s*t&&Math.abs(s-t)<2;
}
function pair(list,t,shift=0,glide,plans){
  const j=list.findIndex(p=>p.t+shift>t);
  if(j<=0)return null;
  const a=list[j-1],b=list[j],dt=b.t-a.t;
  if(distance(a,b)>dt*(a.ground&&b.ground?110:240))return null;
  // Small differences between two stationary fixes are not taxi motion.
  if(a.ground&&b.ground&&Math.max(a.knots,b.knots)<.5)return null;
  if(dt>12){
    // One missed observation can also split a normal 20–30 kt taxi.
    // Require a consistent speed and course, and check the full pavement
    // once per pair. Never extend the path beyond the second observation.
    const cached=plans?.get(a);
    if(cached?.b===b && cached.straight)return {...cached,f:(t-shift-a.t)/dt};
    const d=distance(a,b),fast=Math.max(a.knots,b.knots)>16;
    if(dt>25||!a.ground||!b.ground||!a.ident||a.ident!==b.ident||a.type!==b.type||
       Math.max(a.knots,b.knots)>30||d<1||d>(fast?300:125)||d/dt>Math.max(a.knots,b.knots)*.65+1)return null;
    if(fast && (Math.abs(a.knots-b.knots)>5 || d/dt>16))return null;
    if(dt>20||d>45||Math.max(a.knots,b.knots)>15){
      const prev=list[j-2];
      const stable=prev?.ground&&prev.ident===a.ident&&a.t-prev.t<=12&&aligned(prev,a,b);
      if(!(stable || (headingAgrees(a,b,a)&&headingAgrees(a,b,b)))||
        Math.min(a.knots,b.knots)<2||Math.abs(d/dt-(a.knots+b.knots)*.257222)>1.3)return null;
      return pavedLine(glide,a,b)?{a,b,dt,f:(t-shift-a.t)/dt,straight:true}:null;
    }
    if(!pavedLine(glide,a,b))return null;
  }
  return {a,b,dt,f:(t-shift-a.t)/dt};
}
function position({a,b,f}){
  return {x:a.x+f*(b.x-a.x),z:a.z+f*(b.z-a.z),height:a.height+f*(b.height-a.height)};
}
function add(map,key,p){
  const l=map.get(key)||[],a=l.at(-1);
  if(a && (p.t-a.t<.45 || p.x===a.x && p.z===a.z && p.knots>=2 && a.knots>=2))return;
  l.push(p);
  while(l.length>32 || p.t-l[0].t>60)l.shift();
  map.set(key,l);
}
function velocity(a,b){
  const dt=b.t-a.t;
  return {vx:(b.x-a.x)/dt,vz:(b.z-a.z)/dt,vh:(b.height-a.height)/dt};
}
function pose(segment,source,A,glide){
  const {a,b,f,dt}=segment;
  const {vx,vz}=velocity(a,b);
  const yaw=Math.atan2(-vz,vx),speed=Math.hypot(vx,vz);
  const phase=a.ground?(speed<.25?'Stopped on ground':speed>21?'Ground roll':'Taxiing'):
    b.height<a.height?'Final approach':b.height>a.height?'Climbing':'Airborne';
  const base={x:a.x,z:a.z,height:a.height,yaw,speed,phase,pitch:0,bank:0};
  if(!segment.straight && A && source==='fia' && dt>=1 && speed>.25){
    if(!segment.plan){
      const plan={base,row:a,duration:dt,ground:a.ground,sample:()=>base};
      segment.plan=A.movement.connect(plan,b,a.at,b.at,A.util,glide);
    }
    if(segment.plan.buffered){
      const q=segment.plan.sample(f*dt);
      if(Number.isFinite(q.height+q.x+q.z+q.speed+q.yaw+q.pitch+q.bank)){
        // The connector recomputes pressure heights. Preserve a short flare
        // across a fix, then settle onto the roll without cycling reverse.
        if(a.flareEnd || b.flareEnd){
          q.height=a.height+(b.height-a.height)*f;
          q.phase=q.height>0?'Final approach':'Landing roll';
          q.pitch=Math.max(q.pitch,.035);
        }
        return q;
      }
    }
  }
  return {...base,...position(segment)};
}

export class CombinedMovement {
  constructor({delay=6,A,glide,reconcile=true}={}){
    this.reconcile=reconcile;
    this.regional={A:[],D:[]};
    this.models=new Map();
    this.delay=delay;this.A=A;this.glide=glide;
    this.feeds={fia:new Map(),tais:new Map()};
    this.board={A:new Map(),D:new Map()};this.tfdm=new Map();
    this.previous=new Map();this.links=new Map();this.offsets=[];
    this.plans=new WeakMap();this.pending=[];this.last=-Infinity;
  }
  ingest(event){
    if(event.received<this.last || event.received<this.now)throw Error('Input must be in receipt order');
    this.last=event.received;
    const {source,id}=event;
    if(!this.feeds[source]){this.pending.push(event);return}
    if(event.t>event.received+1 || event.received-event.t>60)return;
    if(source==='tais'){
      const prev=this.feeds.tais.get(id)?.at(-1);
      if(prev && event.t-prev.t<=60 && (!event.ident||event.ident===prev.ident))
        event={...event,ident:event.ident||prev.ident,dir:event.dir||prev.dir};
    }
    if(source==='fia'&&this.glide){
      // Use the same runway correction at both ends of each segment.
      const h=this.glide.landingHeight(event,event.x,event.z,event.height)??event.height;
      const previous=this.feeds.fia.get(id)?.at(-1);
      let height=this.glide.runwayHeight(event,event.x,event.z,h);
      // A pressure reading below the field can persist through the flare.
      // Let a still-fast, descending approach round out until braking or
      // three seconds beyond the nominal contact point, whichever comes first.
      if(!height&&!event.ground&&event.knots>95&&event.climb<0&&
         previous?.height>0&&previous.climb<0&&event.t-previous.t<5&&
         previous.knots-event.knots<2 && (previous.flareEnd??Infinity)>event.t){
        event={...event,flareEnd:previous.flareEnd??event.t+3};
        height=Math.min(previous.height,1.5);
      }
      // A blank callsign during pushback may still be the same transponder.
      // Never overwrite a conflicting identity or infer one from a gate.
      if(!event.ident && previous?.ident && previous.ground && event.ground &&
        previous.knots<.5 && event.knots>=2 && event.knots<8 &&
        event.t-previous.t<=60 && event.t>previous.t && event.type && event.type!=='unknown' &&
        event.type===previous.type && Number.isFinite(event.heading)&&Number.isFinite(previous.heading)&&
        Math.abs(angle((event.heading-previous.heading)*Math.PI/180))<.18 &&
        distance(previous,event)<=20 && this.A?.field?.gates?.some(({p})=>
          Math.hypot(previous.x-p[0],previous.z-p[1])<=80)&&pavedLine(this.glide,previous,event))
        event={...event,ident:previous.ident};
      event={...event,height};
    }
    // Keep the timing of a bad report so we don't project through it.
    if(event.ground && this.glide?.paved && !this.glide.paved(event.x,event.z))
      event={...event,offPavement:true};
    add(this.feeds[source],id,event);
  }
  metadata(t){
    while(this.pending.length && this.pending[0].received<=t){
      const e=this.pending.shift();
      if(e.source==='board'){
        this.regional[e.dir]=e.legs.filter(r=>tickets[r.ident.slice(0,3)])
          .map(r=>({...r,dir:e.dir,received:e.received}));
        const rows=new Map();
        for(const r of e.legs){
          const k=callsign(r.ident);
          if(!rows.has(k))rows.set(k,[]);
          rows.get(k).push(r);
        }
        this.board[e.dir]=new Map([...rows].map(([k,v])=>[k,{
          at:e.received,gate:unique([...new Set(v.map(r=>r.gate).filter(Boolean))]),
          dir:e.dir,leg:unique(v)
        }]));
      }else if(e.source==='tfdm' && e.id && e.ident){
        const flights=this.tfdm.get(e.ident)||new Map();
        const old=flights.get(e.id);
        const fresh=e.times.some(Number.isFinite);
        flights.set(e.id,{...e,times:fresh?e.times:old?.times||[],
          runway:e.hasRunway?e.runway:old?.runway,
          assigned:e.hasRunway?e.received:old?.assigned});
        this.tfdm.set(e.ident,flights);
      }
    }
    for(const [k,v] of this.tfdm){
      for(const [id,e] of v)if(t-e.received>300)v.delete(id);
      if(!v.size)this.tfdm.delete(k);
    }
  }
  reconcileRegional(p,t,type){
    const operator=p.ident?.slice(0,3);
    if(!partners[operator]||!type)return;
    const candidates=[];
    // Public live tracks have no FAA flight plan. Require the same airframe,
    // a known marketing partner, number, direction when known, and equipment.
    for(const d of ['A','D']){
      if(p.dir&&p.dir!==d)continue;
      for(const b of this.regional[d]){
        if(!b.trackId||b.trackId!==p.id||t-b.received>90||!regionalMatch(p.ident,b.ident)||
           !Number.isFinite(b.at)||Math.abs(b.at/1000-t)>62*60)continue;
        candidates.push(b);
      }
    }
    for(const f of this.tfdm.get(p.ident)?.values()||[]){
      if(!f.city || p.dir&&p.dir!==f.dir)continue;
      for(const b of this.regional[f.dir]){
        if(t-b.received>90 || b.city!==f.city || !regionalMatch(p.ident,b.ident) ||
           !Number.isFinite(b.at) || Math.abs(b.at/1000-t)>62*60)continue;
        candidates.push(b);
      }
    }
    // A turnaround can share equipment and branding across both legs.
    // Never guess which direction it is travelling from the flight number.
    const agree=key=>unique([...new Set(candidates.map(b=>b[key]))]);
    const market=agree('ident'),equipment=agree('type');
    if(market&&equipment){
      const matchedType=compatibleType(operator,type,equipment);
      if(!matchedType){
        this.models.delete(p.id);return;
      }
      this.models.set(p.id,{at:t,ident:p.ident,market,raw:type,type:matchedType});
      p.gate=agree('gate')||null;
      p.dir=agree('dir')||p.dir;
      const city=agree('city');
      if(p.dir&&city&&/^[A-Z]{3}$/.test(city)&&city!=='AUS'){
        p.boardAdvisory={from:p.dir==='D'?'AUS':city,to:p.dir==='D'?city:'AUS',
          gate:p.gate,received:Math.max(...candidates.map(b=>b.received))};
      }
    }else if(candidates.length){
      this.models.delete(p.id);return;
    }
    // Keep the confirmed paint and model during metadata dropouts.
    // Never carry a gate assignment through a lapse in board coverage.
    const m=this.models.get(p.id);
    if(m && m.ident===p.ident && m.raw===type && t-m.at<=1800){
      p.market=m.market;
      p.partnerNumber=tickets[m.market.slice(0,3)]+m.market.slice(3);
      p.type=m.type;
      p.corrected=m.raw!==m.type;
    }
  }
  annotate(p,t,type){
    const flights=[...(this.tfdm.get(p.ident)?.values()||[])].filter(e=>
      (!p.dir||e.dir===p.dir) && e.times.some(s=>s!=null&&Math.abs(t-s)<(e.dir==='A'?2700:7200)));
    const f=unique(flights);
    const dir=p.dir||f?.dir;
    const rows=(dir?[dir]:['A','D']).map(d=>this.board[d].get(p.ident)).filter(r=>r&&t-r.at<=90);
    // A round trip can retain its flight number. Only completed stand
    // events on this airframe can disambiguate both legs during taxi.
    if(rows.length===2){
      const [a,d]=rows.map(r=>r.leg);
      if(a?.actual&&d?.actual&&a.trackId===p.id&&d.trackId===p.id&&
         a.type===type&&d.type===type&&a.gate&&a.gate===d.gate&&
         a.at<d.at&&d.at<=t*1000)rows.shift();
    }
    p.gate=unique(rows)?.gate||null;p.runway=f && t-f.assigned<=300?f.runway:null;p.event=f?.state||null;
    p.dir=dir;
    // The upcoming-departures list drops a flight at pushback. The board
    // still reports its leg, including to viewers joining during taxi.
    const match=unique(rows),leg=match?.leg,prev=this.previous.get(p.id);
    if(leg && /^[A-Z]{3}$/.test(leg.city) && leg.city!=='AUS'){
      p.dir=match.dir;
      p.boardAdvisory={from:p.dir==='D'?'AUS':leg.city,to:p.dir==='D'?leg.city:'AUS',
        gate:leg.gate,received:match.at};
    }else if(!rows.length && prev?.ident===p.ident && prev.boardAdvisory &&
             (!dir||dir===prev.dir) && t-prev.boardAdvisory.received<=1800){
      p.dir=prev.dir;
      p.boardAdvisory=prev.boardAdvisory;
    }
    if(this.reconcile)this.reconcileRegional(p,t,type);
    return p;
  }
  frame(now){
    if(now<this.last || now<this.now)throw Error('Clock precedes input or previous frame');
    this.now=now;
    const t=now-this.delay,out=new Map(),{fia,tais}=this.feeds;
    this.metadata(t);
    const groups=new Map();
    for(const [j,link] of this.links)if(t-link.stamp>1800)this.links.delete(j);
    for(const [source,map] of Object.entries(this.feeds)){
      for(const [id,l] of map){
        const last=l.at(-1);
        if(t-last.t>60){map.delete(id);this.models.delete(id);if(source==='tais')this.links.delete(id);continue}
        if(!last.ident || t-last.t>12)continue;
        if(!groups.has(last.ident))groups.set(last.ident,{fia:[],tais:[]});
        groups.get(last.ident)[source].push(id);
      }
    }
    // Confirm identity against simultaneous geometry. Estimate cross-source
    // timing only from previously received overlapping airborne fixes.
    for(const g of groups.values()){
      const i=unique(g.fia),j=unique(g.tais);
      if(!i||!j)continue;
      const l=fia.get(i),link=this.links.get(j);
      // Several radar reports can arrive in the same render tick. Match
      // the newest one with an ADS-B fix on each side of its timestamp.
      const q=tais.get(j).findLast(r=>r.ident===l.at(-1).ident && r.t<l.at(-1).t);
      if(!q || (link?.stamp>=q.t && link.i===i))continue;
      const segment=pair(l,q.t);
      if(!segment||segment.a.ground||segment.b.ground)continue;
      const p=position(segment);
      if(distance(q,p)>400)continue;
      this.links.set(j,{i,stamp:q.t,ident:q.ident});
      const {vx,vz}=velocity(segment.a,segment.b),v2=vx*vx+vz*vz;
      const shift=((q.x-p.x)*vx+(q.z-p.z)*vz)/v2;
      if(v2>1600 && Math.abs(shift)<3){
        this.offsets.push(shift);
        if(this.offsets.length>101)this.offsets.shift();
        this.shift=this.offsets.length>=5?[...this.offsets].sort((a,b)=>a-b)[this.offsets.length>>1]:0;
      }
    }
    const backup=new Map();
    for(const [j,l] of tais){
      const last=l.at(-1),link=this.links.get(j);
      if(!last.ident||!last.dir||t-last.t>12)continue;
      const g=groups.get(last.ident);
      if(!g||g.tais.length!==1||g.tais[0]!==j)continue;
      if(link?.ident===last.ident && t-link.stamp<1800 && (!fia.has(link.i)||fia.get(link.i).at(-1).ident===last.ident) && (!g.fia.length||g.fia[0]===link.i)){
        backup.set(link.i,l);
      }else if(!g.fia.length)backup.set('tais:'+j,l);
    }
    const emit=(id,l,alt)=>{
      if(l.at(-1)?.t<t-60&&!alt)return;
      let s=pair(l,t,0,this.glide,this.plans),source='fia',mode='pair';
      const index=l.findLastIndex(p=>p.t<=t),a=l[index],b=l[index-1];
      if(!s && alt && !a?.ground && a?.height!==0){s=pair(alt,t,this.shift||0);source='tais'}
      // Check short taxi segments once per pair, including when both fixes
      // are paved but the straight line between them crosses a grass island.
      const old=s&&this.plans.get(s.a);
      if(s && old?.b===s.b){
        s.plan=old.plan;
        s.blocked=old.blocked;
      }else if(s){
        if(s.a.ground && s.b.ground && s.dt<=12 && this.glide?.paved)
          s.blocked=!pavedLine(this.glide,s.a,s.b);
        this.plans.set(s.a,s);
      }
      let p;
      if(a?.offPavement || s?.blocked || (!s && a?.ground && b?.offPavement && a.knots>=2)){
        // Only hold a recent observation from this leg. Repeated bad fixes
        // must not extend its lifetime or place a plane at its board gate.
        const last=l.findLast(r=>r.t<=t && !r.offPavement);
        if(!last?.ground || last.ident!==a?.ident || t-last.t>maxGroundHold)return;
        p={x:last.x,z:last.z,height:0,speed:0,yaw:(90-(last.heading??0))*Math.PI/180,
          bank:0,pitch:0,phase:'Position held',ident:last.ident,heldSince:last.t};
        mode='parked';
      }else if(s){
        p=pose(s,source,this.A,this.glide);
        p={...p,ident:s.a.ident,dir:s.a.dir||alt?.at(-1)?.dir};
      }else if(a){
        const age=t-a.t;
        source='fia';
        const slow=a.ground && b?.ground && a.ident && a.ident===b.ident && a.knots>=2 && a.knots<=15 &&
          b.knots<=16 && a.t-b.t<=12 && this.glide?.paved;
        const sparse=b?.ground && a.ground && a.ident && b.ident===a.ident && a.knots>=2 &&
          a.knots<=19 && a.t-b.t<=27 && !slow && age<=6 && this.glide?.paved &&
          (a.t-b.t>5 || age>3) && headingAgrees(b,a,a) &&
          Math.abs(distance(a,b)/(a.t-b.t)-a.knots*.514444)<=2;
        if(sparse){
          // After a long interval, use the latest speed and heading instead
          // of extrapolating the mean velocity over the whole gap.
          const yaw=(90-a.heading)*Math.PI/180;
          const direction=(a.x-b.x)*Math.cos(yaw)-(a.z-b.z)*Math.sin(yaw)>0?1:-1;
          const brake=Math.max(0,age-2),v=a.knots*.514444;
          const d=direction*v*(age-brake*brake/8);
          const x=a.x+d*Math.cos(yaw),z=a.z-d*Math.sin(yaw);
          if(Math.abs(d)>32||!pavedLine(this.glide,a,{x,z}))return;
          p={x,z,height:0,speed:v*(1-brake/4),yaw,pitch:0,bank:0,phase:'Taxiing',ident:a.ident};
          mode='project';
        }else if(b && (slow?age<=10:age<=6 && a.t-b.t<=5) && b.ground===a.ground && a.knots>=2){
          let {vx,vz,vh}=velocity(b,a),speed=Math.hypot(vx,vz);
          // Position quantization and repeated fixes can give an implausibly
          // low segment speed. Use reported air motion only for short coasts.
          if(!a.ground && a.height>0 && a.track!=null && speed<a.knots*.514444*.65){
            speed=a.knots*.514444;
            vx=speed*Math.sin(a.track*Math.PI/180);
            vz=-speed*Math.cos(a.track*Math.PI/180);
            vh=(a.climb||0)*.00508;
          }
          if(speed>Math.min(a.ground?110:240,1.6*a.knots*.514444+4))return;
          // Borrow the existing movement model's straight, paved taxi rule.
          // Never extend a turn, aircraft on final or a high-speed roll.
          let coast=age;
          const prior=l[index-2];
          const steady=slow && prior?.ground && prior.ident===a.ident && b.t-prior.t<=12 &&
            speed>=1 && speed<=8 && Math.abs(a.knots-b.knots)<=3 &&
            Math.abs(speed-a.knots*.514444)<=1.5 && aligned(prior,b,a);
          if((steady || (slow && speed>=5 && speed<8 && headingAgrees(b,a,a) && headingAgrees(b,a,b) && Math.abs(speed-a.knots*.514444)<1)) && age>3){
            // Stable taxi motion only. Brake to rest over the next seven
            // seconds. No continuation through an observed turn.
            const extra=age-3;
            coast=3+extra*(1-extra/14);
            if(!pavedLine(this.glide,a,{x:a.x+coast*vx,z:a.z+coast*vz}))return;
            speed*=1-extra/7;
          }else if(slow && age>3 && speed<6){
            // Brake progressively through a slow reporting gap. Limit travel
            // and require pavement along the whole path, even in pushback.
            const v=a.knots*.514444;
            if(speed<.4 || speed>v+2 || speed<v*.45)return;
            const extra=age-3;
            coast=3+extra*(1-extra/14);
            if(speed*coast>26)return;
            for(let n=0;n<coast;n++)if(!this.glide.paved(a.x+vx*n,a.z+vz*n))return;
            speed*=1-extra/7;
          }else if(age>3){
            const c=l[index-2];
            if(age>6||a.t-b.t>5||!a.ground||!c?.ground||speed<2||speed>18||!this.glide?.paved||
               b.t-c.t>5||Math.abs(a.knots-b.knots)>4)return;
            const prev=velocity(c,b);
            if((vx*prev.vx+vz*prev.vz)<.985*speed*Math.hypot(prev.vx,prev.vz)||
               Math.abs(speed-Math.hypot(prev.vx,prev.vz))>2)return;
            for(let n=1;n<age;n++)if(!this.glide.paved(a.x+vx*n,a.z+vz*n))return;
          }
          const x=a.x+coast*vx,z=a.z+coast*vz;
          if(a.ground && this.glide?.paved && !pavedLine(this.glide,a,{x,z}))return;
          const yaw=a.ground&&speed<12&&a.heading!=null?(90-a.heading)*Math.PI/180:Math.atan2(-vz,vx);
          p={x,z,height:a.ground?0:Math.max(a.height?1:0,a.height+vh*age),speed,yaw,
            pitch:0,bank:0,phase:a.ground?(speed>21?'Ground roll':'Taxiing'):'Airborne',ident:a.ident};
          mode='project';
        }else if(a.ground && a.knots<2 && age<=60){
          // A stopped transponder at a mapped stand can go quiet before
          // pushback. Keep the observed location, never snap to a board gate.
          const stand=a.knots<.5 && this.A?.field?.gates?.some(({p})=>
            Math.hypot(a.x-p[0],a.z-p[1])<=80);
          if(age>30&&!stand)return;
          p={x:a.x,z:a.z,height:0,speed:0,yaw:(90-(a.heading??0))*Math.PI/180,pitch:0,bank:0,phase:'Stopped on ground',ident:a.ident};
          mode='parked';
          const next=l[index+1];
          if((stand || (age<=30 && a.knots<.5)) && next?.ground && next.ident && next.ident===a.ident &&
             next.knots>=2 && next.knots<8 && next.t-a.t>20 && next.t-a.t<=60){
            const d=distance(a,next);
            const duration=next.t-(next.received-this.delay);
            // Only move once we have evidence of pushback, and only if
            // the remaining playback buffer can absorb the displacement.
            if(d>1 && duration>1 && d/duration<=3.5 && t>=next.received-this.delay &&
               Array.from({length:17},(_,i)=>i/16).every(k=>
                 this.glide?.paved(a.x+k*(next.x-a.x),a.z+k*(next.z-a.z)))){
              const f=Math.max(0,1-(next.t-t)/duration);
              const u=f*f*(2-f);
              p.x+=u*(next.x-a.x);p.z+=u*(next.z-a.z);
              p.speed=d/duration*f*(4-3*f);
              p.phase='Taxiing';
              mode='pair';
            }
          }
        }
      }
      if(!p)return;
      p.dir??=a?.dir;
      const prev=this.previous.get(id);
      if(!Number.isFinite(p.height+p.x+p.z+p.speed+p.yaw+p.bank+p.pitch))return;
      // Keep a stopped aircraft still across small GPS changes. Compare
      // against the displayed anchor so a series of fixes cannot drift.
      if(p.phase==='Stopped on ground' && prev?.phase===p.phase && prev.ident===p.ident &&
         a?.knots<.5 && distance(prev,p)<5){
        p.x=prev.x;p.z=prev.z;p.yaw=prev.yaw;
      }
      if(prev && t>prev.t){
        const dt=t-prev.t,step=distance(p,prev),max=(Math.max(prev.speed,p.speed)*1.3+3)*dt;
        // A correction must not teleport an aircraft across the scene.
        // Reacquire after a visibility break when the sources disagree badly.
        if(step>max+Math.max(15,p.speed*1.6))return;
        if((p.speed>25 || p.height>0) && prev.speed>25 && dt<=.5){
          // Resolve an along-track clock residual over several frames. A late
          // handoff must never make the jet slide backward or sideways.
          const ux=Math.cos(prev.yaw),uz=-Math.sin(prev.yaw);
          const dx=p.x-prev.x,dz=p.z-prev.z;
          const forward=Math.min(max,Math.max(.55*Math.min(p.speed,prev.speed)*dt,dx*ux+dz*uz));
          const lateral=Math.max(-forward*.12,Math.min(forward*.12,dz*ux-dx*uz));
          p.x=prev.x+forward*ux-lateral*uz;
          p.z=prev.z+forward*uz+lateral*ux;
        }else if(step>max){
          p.x=prev.x+(p.x-prev.x)*max/step;p.z=prev.z+(p.z-prev.z)*max/step;
        }
        const verticalLimit=Math.max(8,Math.min(38,p.speed*.27))*dt;
        p.height=prev.height+Math.max(-verticalLimit,Math.min(verticalLimit,p.height-prev.height));
        // A new ground-to-ground segment has no pitch information. Keep
        // lowering the nose from first contact across report boundaries.
        if(!p.height && p.speed>12 && prev.ident===p.ident && dt<1 &&
           p.phase!=='Takeoff roll' && p.phase!=='Rotating'){
          const contact=prev.contact ?? (prev.height>0 && prev.phase==='Final approach' ?
            {t,pitch:Math.max(prev.pitch,p.pitch)} : null);
          if(contact && t-contact.t<3.5){
            const f=(t-contact.t)/3.5;
            p.contact=contact;
            p.phase='Landing roll';
            p.pitch=contact.pitch*(1-f*f*(3-2*f));
          }
        }
        for(const key of ['pitch','bank']){
          const rate=key==='pitch'?.085:.3;
          p[key]=prev[key]+Math.max(-rate*dt,Math.min(rate*dt,p[key]-prev[key]));
        }
        // Derive high-speed heading from the final corrected path.
        if(p.speed>25 && step>1)p.yaw=Math.atan2(prev.z-p.z,p.x-prev.x);
        const turn=angle(p.yaw-prev.yaw),limit=dt*(p.speed>25?.25:.65);
        p.yaw=prev.yaw+Math.max(-limit,Math.min(limit,turn));
      }
      // A curved connector or a frame-rate correction can still leave the
      // pavement even when the original line was clear.
      if(!p.height && this.glide?.paved && !this.glide.paved(p.x,p.z)){
        if(!prev || prev.height || prev.ident!==p.ident || t-(prev.heldSince??prev.t)>maxGroundHold)return;
        Object.assign(p,{x:prev.x,z:prev.z,yaw:prev.yaw,speed:0,phase:'Position held',heldSince:prev.heldSince??prev.t});
        mode='parked';
      }
      if(!p.height && p.speed>12 && prev?.phase==='Landing roll' && p.phase!=='Takeoff roll' && p.phase!=='Rotating')
        p.phase='Landing roll';
      out.set(id,this.annotate({...p,id,t,mode,source},t,a?.type??l.at(-1)?.type));
    };
    for(const [id,l] of fia)emit(id,l,backup.get(id));
    for(const [id,l] of backup)if(!fia.has(id))emit(id,[],l);
    this.previous=out;
    return out;
  }
}

// Live preview uses one playout clock across all aircraft and poll rates.
// The 8 s stream's measured P95 segment readiness rounds up to 11 s.
// Spend one additional second on a centered position filter. The existing
// connector still owns yaw, height, wheels-on/off and the aircraft animations.
export const playoutDelay=12;
export class DisplayMovement {
  get delay(){return playoutDelay}
  constructor(options={}){
    this.engine=new CombinedMovement({...options,delay:playoutDelay-1});
    this.frames=[];
  }
  // The ticket is a display label. Do not advance the simulation clock,
  // change the model or assign a gate from newer board observations.
  labels=new Map();
  updateLabel(event){
    this.labels.set(event.dir,event);
  }
  ingest(event){
    if(event.source==='board')this.updateLabel(event);
    this.engine.ingest(event);
  }
  ticket(p,now){
    if(!partners[p.ident?.slice(0,3)])return;
    const type=this.engine.feeds.fia.get(p.id)?.findLast(r=>r.t<=p.t && r.ident===p.ident)?.type;
    if(!type)return;
    let match;
    for(const [dir,event] of this.labels){
      if((p.dir && dir!==p.dir)||now-event.received>90)continue;
      for(const leg of event.legs){
        if(!leg.trackId || leg.trackId!==p.id || !regionalMatch(p.ident,leg.ident) ||
           !Number.isFinite(leg.at) || Math.abs(leg.at/1000-now)>62*60)continue;
        if(!compatibleType(p.ident.slice(0,3),type,leg.type) ||
           (match && (leg.ident!==match.ident || leg.type!==match.type)))return;
        match=leg;
      }
    }
    if(match)return tickets[match.ident.slice(0,3)]+match.ident.slice(3);
  }
  get shift(){return this.engine.shift}
  frame(now){
    const frames=this.frames,t=now-this.delay;
    const current={time:t+1,poses:this.engine.frame(now)};
    if(frames.at(-1)?.time===current.time)frames.pop();
    if(current.time-frames.at(-1)?.time>.3)frames.length=0;
    const prev=frames.at(-1);
    if(prev)this.keepTaxiVisible(prev,current);
    frames.push(current);
    while(frames.length>1&&frames[1].time<=t-1)frames.shift();
    if(frames[0].time>t)return new Map();
    const result=centeredFrame(frames,t,this.engine.glide);
    for(const p of result.values()){
      if(!p.partnerNumber && partners[p.ident?.slice(0,3)])p.displayTicket=this.ticket(p,now);
    }
    return result;
  }
  // A failed projection should stop a taxi, not remove the aircraft from
  // the roster. Keep display holds separate from the observation engine:
  // they cannot refresh a fix, confirm a gate or seed another projection.
  keepTaxiVisible(prev,current){
    const {glide,feeds}=this.engine;
    if(!glide?.paved)return;
    const dt=current.time-prev.time;
    for(const [id,last] of prev.poses){
      if(last.height!==0 || last.source!=='fia' || !last.ident ||
         (last.phase!=='Taxiing' && last.taxiHold==null))continue;
      const pose=current.poses.get(id);
      if(pose && last.taxiHold==null)continue;
      const fix=feeds.fia.get(id)?.findLast(r=>r.t<=current.time);
      if(!fix?.ground || fix.offPavement || fix.ident!==last.ident || fix.knots>30)continue;
      const since=last.taxiHold??fix.t;
      if(current.time-since>30)continue;
      let next;
      if(!pose){
        next={...last,t:current.time,phase:'Position held',speed:0,mode:'parked',
          taxiHold:since,pitch:0,bank:0};
      }else{
        // Ease back onto a recovered track without cutting through grass.
        if(pose.ident!==last.ident || pose.height || pose.phase!=='Taxiing')continue;
        const step=distance(last,pose),limit=Math.min(20,pose.speed*1.3+3)*dt;
        if(step<=limit || step>300 || !pavedLine(glide,last,pose))continue;
        const f=limit/step,turn=angle(pose.yaw-last.yaw);
        next={...pose,x:last.x+f*(pose.x-last.x),z:last.z+f*(pose.z-last.z),
          yaw:last.yaw+Math.max(-dt*.65,Math.min(dt*.65,turn)),taxiHold:since};
      }
      if(current.poses===this.engine.previous)current.poses=new Map(current.poses);
      current.poses.set(id,next);
    }
  }
}

// Resample at fixed time offsets so the filter does not depend on frame rate.
// Symmetric pairs leave constant-speed motion unchanged, including in reverse.
// Missing observations cut the window. Do not span a disappearance, move a
// stopped plane, or use later metadata to label an earlier flight.
export function centeredFrame(frames,t,glide){
  const taps=[];
  let i=0;
  for(let k=-5;k<=5;k++){
    const time=t+k/5;
    while(i+1<frames.length&&frames[i+1].time<=time)i++;
    const a=frames[i],b=frames[i+1];
    taps.push({i,f:b?(time-a.time)/(b.time-a.time):0});
  }
  const center=taps[5].i,out=new Map();
  for(const [id,p] of frames[center].poses){
    let lo=center,hi=center;
    const same=q=>q&&q.mode!=='parked'&&(!q.ident||!p.ident||q.ident===p.ident);
    while(lo>0&&same(frames[lo-1].poses.get(id)))lo--;
    while(hi+1<frames.length&&same(frames[hi+1].poses.get(id)))hi++;
    const at=({i,f})=>{
      const a=frames[i].poses.get(id);
      if(i<lo||i>hi||f<0||!a)return null;
      if(f===0)return a;
      if(i===hi)return null;
      const b=frames[i+1].poses.get(id);
      return {x:a.x+f*(b.x-a.x),z:a.z+f*(b.z-a.z)};
    };
    const base=p.mode==='parked'?p:at(taps[5])||p;
    let dx=0,dz=0;
    if(p.mode!=='parked'){
      // Triangular kernel, 11 samples, total weight 36. Missing pairs
      // contribute zero correction rather than shifting the center of time.
      for(let k=1;k<=5;k++){
        const a=at(taps[5-k]),b=at(taps[5+k]);
        if(!a||!b)break;
        dx+=(6-k)*(a.x+b.x-2*base.x)/36;
        dz+=(6-k)*(a.z+b.z-2*base.z)/36;
      }
    }
    const scale=Math.min(1,(p.speed>25?3:1)/Math.hypot(dx,dz));
    const x=base.x+dx*scale,z=base.z+dz*scale;
    // Both the sub-frame interpolation and the smoothing offset can be
    // unsafe. Fall back only to a position verified on the ground map.
    let point={x,z};
    if(!p.height && glide?.paved && !glide.paved(x,z)){
      if(glide.paved(base.x,base.z))point=base;
      else if(glide.paved(p.x,p.z))point=p;
      else continue;
    }
    const displayed={...p,t,x:point.x,z:point.z};
    // The one-second delay rarely lands exactly on a render frame.
    // Resample attitude and altitude at the same time as the position
    // instead of repeating a height and jumping two frames on the next.
    const f=taps[5].f;
    if(f>0 && center<hi && p.mode!=='parked'){
      const next=frames[center+1].poses.get(id);
      if(p.height>0)displayed.height=p.height+f*(next.height-p.height);
      for(const key of ['pitch','bank','speed']){
        if(Number.isFinite(next[key]) && Number.isFinite(p[key]))
          displayed[key]=p[key]+f*(next[key]-p[key]);
      }
      if(Number.isFinite(next.yaw) && Number.isFinite(p.yaw))
        displayed.yaw=p.yaw+f*angle(next.yaw-p.yaw);
    }
    out.set(id,displayed);
  }
  return out;
}

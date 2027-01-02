// Plan once per observation. The frame loop only interpolates approved paths.
// Positions are metres in the same east/south frame as the terminal model.
(() => {
  const AUS=window.AUS, {dist,inside,segDist,at}=AUS.util;
  const rad=Math.PI/180, yaw=degrees=>(90-degrees)*rad;
  const delta=a=>Math.atan2(Math.sin(a),Math.cos(a));
  const point=p=>[p.x,p.z];
  const stands=new Map();
  function gateMatch(plane){
    const {row}=plane.flight;
    if(row.alt!=='ground' || row.knots>=2.5) return;
    if(!stands.has(plane.type)){
      const rows=AUS.field.gates.map(g=>({gate:g.ref,type:plane.type}));
      stands.set(plane.type,AUS.computePark(window.FLEET,window.Aircraft,rows).park);
    }
    const candidates=[];
    for(const g of stands.get(plane.type)){
      const distance=dist(point(plane.pose),[g.pos[0],g.pos[2]]);
      if(distance<=32) candidates.push({gate:g.gate,distance,yaw:g.rotY});
    }
    candidates.sort((a,b)=>a.distance-b.distance);
    const [first,second]=candidates;
    if(!first || first.distance>24 || second && second.distance-first.distance<9) return;
    if(row.heading!=null && Math.abs(delta(plane.pose.yaw-first.yaw))>55*rad) return;
    return first;
  }

  // Moving tracks need alignment on pavement. Only a stationary display
  // correction can search farther, using heading just to choose the facing.
  function match(p,course,linesets=[AUS.field.runways,AUS.field.taxiways],stoppedRange=0){
    let best;
    for(const lines of linesets){
      for(const line of lines){
        let along=0;
        for(let i=1;i<line.p.length;i++){
          const a=line.p[i-1],b=line.p[i],len=dist(a,b);
          if(!len) continue;
          const ux=(b[0]-a[0])/len,uz=(b[1]-a[1])/len;
          const dot=ux*Math.cos(course)-uz*Math.sin(course);
          const s=Math.max(0,Math.min(len,(p[0]-a[0])*ux+(p[1]-a[1])*uz));
          const d=Math.hypot(p[0]-a[0]-ux*s,p[1]-a[1]-uz*s);
          const eligible=stoppedRange?d<=stoppedRange:d<=(line.width||18)/2 && Math.abs(dot)>0.91;
          const score=stoppedRange?d:d+40*(1-Math.abs(dot));
          if(eligible && (!best || score<best.score))
            best={line,score,offset:along+s,sign:Math.sign(dot),runway:lines===AUS.field.runways};
          along+=len;
        }
        if(best?.line===line) best.length=along;
      }
      if(best) break;
    }
    return best;
  }

  function runwayHint(plan,atis,now){
    if(!atis || now-atis.asOf>5400000 || plan.row.example || plan.course==null) return '';
    const {base,course,ground,row}=plan;
    if(base.height>900 || row.knots<35) return '';
    for(const line of AUS.field.runways){
      let a=line.p[0],b=line.p.at(-1);
      if(a[1]>b[1]) [a,b]=[b,a];
      const south=Math.sin(course)<0;
      const ref=line.ref.split('/')[south?0:1];
      if(!south) [a,b]=[b,a];
      const length=dist(a,b),ux=(b[0]-a[0])/length,uz=(b[1]-a[1])/length;
      const x=base.x-a[0],z=base.z-a[1],s=x*ux+z*uz;
      if(ux*Math.cos(course)-uz*Math.sin(course)<0.985 || Math.abs(x*uz-z*ux)>(ground?23:90)) continue;
      if(ground && s>=0 && s<=length && [...atis.arrivals,...atis.departures].includes(ref)) return 'Runway '+ref;
      if(!ground && s<0 && s>-10000 && row.climb<0 && atis.arrivals.includes(ref)) return 'Approach '+ref;
      if(!ground && s>0 && s<length+6000 && row.climb>0 && atis.departures.includes(ref)) return 'Climb from '+ref;
    }
    return '';
  }

  const fences=[AUS.serviceWall,AUS.westFence,AUS.westBlast,AUS.northBlast,AUS.cornerBlast];
  const terminal=AUS.field.buildings.find(b=>b.aeroway==='terminal').p;
  function clear(p,radius){
    if(inside(p,terminal)) return false;
    for(const line of [terminal,...fences]){
      for(let i=line===terminal?0:1;i<line.length;i++)
        if(segDist(p,line.at(i-1),line[i])<radius) return false;
    }
    return !AUS.apronMasts.some(m=>dist(p,m)<radius);
  }

  function radius(spec){
    return 2+Math.max(...spec.wing.stations.map(w=>w.z),spec.origin,spec.length-spec.origin);
  }

  // Continue a moving track along connected centre lines. At the end of
  // a mapped way, prefer the smallest turn and never double back.
  function taxiRoute(start,path,course,limit){
    const points=[start], names=[],seen=new Set();
    let {line,sign,offset,length}=path, total=0;
    while(line && total<limit && !seen.has(line)){
      seen.add(line);
      names.push({distance:total,ref:line.ref});
      const left=sign>0?length-offset:offset;
      // Keep the actual vertices of short, curved connectors. Stepping
      // every twelve metres cuts across the inside of these bends.
      let station=sign>0?0:length;
      for(let i=sign>0?1:line.p.length-2;line.p[i] && total<limit;i+=sign){
        const q=line.p[i];
        station+=sign*dist(line.p[i-sign],q);
        if(sign*(station-offset)<=0) continue;
        const gap=dist(points.at(-1),q);
        if(gap>0.25){ points.push(q); total+=gap; }
      }
      if(total>=limit) break;
      const end=line.p.at(sign>0?-1:0);
      const prev=at(line.p,offset+sign*Math.max(0,left-12)).p;
      const heading=left>2?Math.atan2(prev[1]-end[1],end[0]-prev[0]):course;
      let best;
      for(const next of AUS.field.taxiways){
        if(seen.has(next) || !next.ref) continue;
        let s=0;
        for(let j=0;j<next.p.length;j++){
          if(j) s+=dist(next.p[j-1],next.p[j]);
          if(dist(next.p[j],end)>1.5) continue;
          const len=AUS.util.length(next.p);
          for(const dir of [-1,1]){
            const reach=Math.min(20,dir>0?len-s:s);
            if(reach<3) continue;
            const q=at(next.p,s+dir*reach).p;
            const turn=Math.abs(delta(Math.atan2(end[1]-q[1],q[0]-end[0])-heading));
            const score=turn+(next.ref===line.ref?0:0.16);
            if(turn<1.65 && (!best || score<best.score)) best={line:next,sign:dir,offset:s,length:len,score};
          }
        }
      }
      if(!best) break;
      ({line,sign,offset,length}=best);
    }
    return {points,names,total};
  }

  const stripDistance=pos=>Math.min(...AUS.field.runways.map(r=>
    segDist(pos,r.p[0],r.p.at(-1))-r.width/2));

  // The painted line guides the nose gear. On a bend a tangent at the
  // model origin leaves the wheel several metres outside the turn.
  const noseArm=spec=>spec.origin-spec.gear[0].s;
  const shift=(q,d)=>({x:q.x+d*Math.cos(q.yaw),z:q.z-d*Math.sin(q.yaw)});
  function taxiTrack(points,arm,atNose=false){
    const line=AUS.steer.track(points,{radius:32,ease:1,cut:7});
    // Keep the paint geometry sharp. Set speed by the turn across the
    // aircraft, not the angle at each individual map vertex.
    line.bend=s=>{
      const front=atNose?s:s+arm;
      return Math.abs(delta(line.pose(front).yaw-line.pose(front-arm).yaw))/arm;
    };
    return line;
  }
  function taxiPose(line,s,arm){
    const q=line.pose(s), ahead=Math.min(arm,line.length-s);
    if(ahead<0.01) return q;
    const nose=line.pose(s+ahead), yaw=Math.atan2(q.z-nose.z,nose.x-q.x);
    return {...shift({...nose,yaw},-ahead),yaw};
  }

  function simulateTaxi(p,path,glide,horizon,old,atis,exitRoute){
    const {base,course,radius}=p;
    // With frequent updates, slowing every straight by 15% builds a
    // persistent deficit. Keep queue pacing and corner braking in drive().
    const current=horizon<=60 && old?.reportedGround && dist(point(old),point(base))<180 && !old.departure;
    const cruise=base.speed<1.28?base.speed:
      current?Math.min(14,Math.max(2,base.speed)):Math.min(9.5,Math.max(3.5,base.speed*0.85));
    const arm=noseArm(p.plane.spec);
    const start=at(path.line.p,path.offset).p;
    const arriving=old && old.t<p.row.at && p.row.at-old.t<=240000 && !old.departure &&
      (old.phase==='Final approach' || old.phase==='Landing roll' || old.taxiway===path.line.ref);
    const turn=horizon<=60 && eastJunction(start,path,course,atis,p.row.at);
    const route=exitRoute || turn || ((arriving || horizon<=60) && continueExit(start,path,course)) || taxiRoute(start,path,course,cruise*horizon+80);
    if(route.total<8) return false;
    const line=taxiTrack(route.points,arm);
    // A flight already turning off a runway may finish its exit. Stop
    // inbound traffic short of the strip, including the wing clearance.
    // Hold far enough back for a wide-body on the runway, even when
    // the taxiing aircraft itself has a much smaller wingspan.
    const setback=Math.max(radius,55);
    const exit=stripDistance(start)<setback;
    let end=line.length, clearance=stripDistance(start);
    for(let d=0;d<line.length+3;d+=3){
      const q=taxiPose(line,Math.min(d,line.length),arm), pos=point(q), gap=stripDistance(pos);
      if((gap<setback && (gap<clearance-1 || d>260)) || !glide.paved(...pos) || !clear(pos,radius)){
        end=d-4;
        break;
      }
      clearance=Math.max(clearance,gap);
    }
    if(end<8 || (exit && clearance<setback)) return false;
    let drive;
    function pace(speed){
      drive=AUS.steer.drive(line,{from:0,to:end,v0:Math.min(12,base.speed,Math.sqrt(2*end)),cruise:speed,turn:0.14,brake:1.05});
      p.duration=Math.min(horizon,drive.duration);
      p.stop=drive.duration<=horizon;
    }
    const names=route.names.map(n=>({...n,distance:n.distance===0?0:line.station(n.distance)}));
    p.taxi=true;
    if(exit) pace(cruise);
    else p.lane={...path,cruise,pace};
    p.exit=exit;
    p.simulated=true;
    p.label=path.line.ref?'Taxiway '+path.line.ref+' · estimated':'';
    p.sample=t=>{
      // A correction can shorten the outer animation clock. Sample the
      // original drive to its own stop, including its final braking ramp.
      const {s,v}=drive.at(Math.min(horizon,t)), q=taxiPose(line,s,arm);
      const ref=names.findLast(n=>s>=n.distance)?.ref;
      return {...base,...q,speed:v,phase:'Taxiing',taxiway:ref};
    };
    return true;
  }

  // Directed runs of [taxiway, first vertex, last vertex] in field.js, as in
  // trafficRoute. Include the actual curved junctions (unnamed ways), then
  // follow the receiving centreline clear of the intersection. No gate guess.
  const arrivalWays={
    '18R':[
      [[0,0,22],[76,0,11],[1,42,39]],                 // G to C
      [[15,0,36],[4,23,24],[80,13,0],[1,51,49]],     // T to C
      [[1,94,85]]                                     // far end C
    ],
    '36L':[
      [[4,0,24],[80,13,0],[1,51,49]],                // T to C
      [[28,0,26],[0,20,22],[76,0,11],[1,42,39]],     // G to C
      [[1,0,7]]
    ],
    '18L':[
      [[31,16,0],[2,16,35],[87,14,13]],              // J to B
      [[12,47,12],[54,13,0],[87,26,25]],             // K to B
      [[9,75,35],[70,0,12],[87,30,29]],              // L to B
      [[29,0,29],[87,33,32]]                         // M to B
    ],
    '36R':[
      [[2,0,35],[87,14,13]],                         // J to B
      [[0,79,41]],                                    // G across A and B
      [[88,25,0],[32,10,0],[87,1,2]]                 // F to B
    ]
  };
  function exitPath(legs){
    const points=[],names=[];
    let length=0;
    for(const [index,first,last] of legs){
      const way=AUS.field.taxiways[index];
      if(!way?.p[first] || !way.p[last] || first===last) return;
      const {p,ref}=way;
      if(points.length && dist(points.at(-1),p[first])>1) return;
      if(ref && ref!==names.at(-1)?.ref) names.push({ref,distance:length});
      const step=Math.sign(last-first);
      for(let i=first;i!==last+step;i+=step){
        if(points.length) length+=dist(points.at(-1),p[i]);
        points.push(p[i]);
      }
    }
    return {points,names};
  }

  // Eastbound G and H reach the B turn before A. Keep the nose on
  // the connector when departing north. With no runway information
  // slow at the junction until another report resolves the turn.
  function eastJunction(start,path,course,atis,time){
    const h=path.line===AUS.field.taxiways[13] && path.sign<0;
    const g=path.line===AUS.field.taxiways[0] && path.sign>0;
    if(!(h || g) || Math.cos(course)<0.9) return;
    const lead=h?[13,20,8]:[0,30,44];
    const corner=path.line.p[lead[2]];
    if(start[0]>corner[0]+3 || dist(start,corner)>330) return;
    const legs=[lead];
    if(atis && time-atis.asOf<5400000){
      if(!atis.departures.includes('36R')) return;
      if(h) legs.push([45,0,16],[87,11,33]);
      else legs.push([42,15,0],[87,7,33]);
    }
    const route=exitPath(legs);
    if(route) return remaining(route,start,course);
  }

  function remaining(route,start,course){
    const hit=match(start,course,[[{p:route.points}]]);
    if(!hit || hit.sign<0 || hit.score>10 || hit.offset+12>=hit.length) return;
    const points=[start];
    let s=0;
    for(let i=1;i<route.points.length;i++){
      s+=dist(route.points[i-1],route.points[i]);
      if(s>hit.offset+4) points.push(route.points[i]);
    }
    const names=route.names.map(n=>({...n,distance:n.distance-hit.offset}));
    return {points,names,total:hit.length-hit.offset};
  }

  // A report halfway around a turn must continue on the same connector.
  // Only match the outward leg. Traffic approaching a runway still holds.
  function continueExit(start,path,course){
    if(!path.line.ref || stripDistance(start)>=55) return;
    for(const routes of Object.values(arrivalWays)) for(const legs of routes){
      const [index,first,last]=legs[0];
      if(AUS.field.taxiways[index]!==path.line || Math.sign(last-first)!==path.sign) continue;
      const route=exitPath(legs);
      if(!route) continue;
      const tail=remaining(route,start,course);
      if(tail) return tail;
    }
  }

  function landingExit(p,glide,blocked,previous){
    const {sample,touchdown,horizon,radius}=p;
    if(!AUS.steer || touchdown==null || !horizon || p.joinEnd>touchdown) return;
    const down=sample(touchdown), start=point(down), speed=down.speed;
    const hit=match(start,down.yaw,[AUS.field.runways]);
    if(!hit || speed<5) return;
    const ref=hit.line.ref.split('/')[Math.sin(down.yaw)<0?0:1];
    const ux=Math.cos(down.yaw),uz=-Math.sin(down.yaw);
    const along=([x,z])=>(x-down.x)*ux+(z-down.z)*uz;
    const [rx,rz]=hit.line.p[0];
    const off=([x,z])=>Math.abs((x-rx)*uz-(z-rz)*ux);
    // An exit tangent overlaps the runway. A new surface fix rounded to
    // the strip can put the bend inside the 40 m minimum for a NEW turn.
    // Keep the curve already being flown if the report still agrees, and
    // recheck the remaining path against the latest traffic below.
    const old=previous?.get(p.row.trackId||p.row.ident);
    const prior=old?.rollout;
    if(prior && prior.ref===ref && old.t<p.row.at && p.row.at-old.t<=240000 &&
       dist(point(old),start)<=20 &&
       Math.abs(delta(old.yaw-down.yaw))<0.3 && Math.abs(speed-old.speed)<3){
      const path=follow(prior);
      if(path) return path;
    }
    const exits=[], ways=arrivalWays[ref]||[];
    for(const legs of ways){
      const route=exitPath(legs);
      if(!route) continue;
      const {points,names}=route;
      // Some high-speed exits share the runway for hundreds of metres.
      // A late report may still join the tangent, never a turn behind it.
      const bend=points.findIndex(q=>off(q)>12);
      if(bend<1 || off(points[0])>4) continue;
      const runway=along(points[bend]);
      if(runway<40 || runway>speed*(240-touchdown)) continue;
      const brake=Math.max(0,speed**2-10**2)/(2*runway);
      if(brake>3) continue;
      let first=0, skipped=0;
      while(first<bend && along(points[first])<40){
        skipped+=dist(points[first],points[first+1]);
        first++;
      }
      const entry=dist(start,points[first]);
      const shift=entry-skipped;
      const path=[start,...points.slice(first)];
      // Prefer a comfortable rollout on a mid-field exit over running
      // all the way to the opposite threshold just to brake more gently.
      const score=Math.abs(brake-1.55)+(legs===ways.at(-1)?0.7:0);
      exits.push({path,names,shift,score,brake,runway});
    }
    for(const {path:points,names,shift,brake,runway} of exits.sort((a,b)=>a.score-b.score)){
      const line=AUS.steer.track(points,{radius:32,ease:9,cut:7});
      const turn=line.station(runway);
      const labels=names.map(n=>({...n,distance:line.station(n.distance+shift)}));
      const path=follow({line,turn,labels,brake,ref,s:0});
      if(path) return path;
    }
    function follow({line,turn,labels,brake,ref,s:from}){
      let end=line.length;
      const driveTo=to=>AUS.steer.drive(line,{from,to,v0:speed,cruise:speed,
        brake:Math.min(2.2,Math.max(horizon<=60?0.9:1.8,brake+0.05)),caps:[[turn,10]],turn:0.14});
      let drive=driveTo(end);
      // A long final can leave enough prediction time to exit, but not
      // to finish the entire taxi leg. Shorten only the part off the strip.
      if(touchdown+drive.duration>240){
        end=drive.at(240-touchdown-6).s;
        if(end<=turn) return;
        drive=driveTo(end);
      }
      const duration=touchdown+drive.duration;
      if(duration>240 || drive.at(drive.when(turn)).v>14 || stripDistance(point(line.pose(end)))<55) return;
      const path=[];
      for(let s=from;;s=Math.min(s+4,end)){
        const pos=point(line.pose(s)), when=p.row.at+1000*(touchdown+drive.when(s));
        if(!glide.paved(...pos) || !clear(pos,radius) || blocked(p,pos,when)) return;
        path.push({owner:p,pos,until:s===end?Infinity:when});
        if(s===end) break;
      }
      p.duration=duration;
      p.exit=true;
      p.stop=true;
      p.sample=t=>{
        if(t<touchdown) return sample(t);
        const {s,v}=drive.at(t>=duration?drive.duration:t-touchdown), taxi=s>=turn;
        return {...down,...line.pose(s),speed:v,pitch:t<touchdown+3.5?sample(t).pitch:0,
          rollout:taxi || turn-s>120?undefined:{line,turn,labels,brake,ref,s},
          phase:taxi?'Taxiing':'Landing roll',taxiway:taxi?labels.findLast(n=>s>=n.distance)?.ref:undefined};
      };
      return path;
    }
  }

  // A pressure altitude can appear while the wheels are still rolling.
  // Only infer contact near the start of an active departure centreline.
  const minimumRoll=1200;
  function rollingFix(row,base,old,atis,now,horizon){
    if(row.example || row.heading==null || row.knots<35 || row.knots>165 ||
       base.height>15 || row.climb<0 || row.climb>300 || old?.height>0 ||
       !Number.isFinite(atis?.asOf) || now-atis.asOf>5400000 || now-row.at>1000*Math.max(30,horizon)) return false;
    const course=yaw(row.track??row.heading);
    const hit=match(point(base),course,[AUS.field.runways]);
    if(!hit || hit.score>13 || Math.abs(delta(base.yaw-course))>0.18) return false;
    const {line,sign,offset,length}=hit;
    const ref=line.ref.split('/')[Math.sin(course)<0?0:1];
    return (sign>0?offset:length-offset)<minimumRoll && atis.departures.includes(ref) &&
      (!atis.arrivals.includes(ref) || old?.departure?.ref===ref);
  }

  // Blend only between aligned, fresh surface observations. Limit the
  // peak velocity correction and finish before the braking segment.
  function rollOffset(old,base,row,now,heading,duration){
    if(!old?.reportedGround || old.height || old.t>=row.at || row.at-old.t>45000 ||
       old.departure || Math.abs(delta(old.yaw-heading))>0.14) return;
    const dx=old.x-base.x,dz=old.z-base.z,age=((old.renderedAt??now)-row.at)/1000;
    if(Math.abs(dx*Math.sin(heading)+dz*Math.cos(heading))>8) return;
    const x=dx-age*base.speed*Math.cos(heading), z=dz+age*base.speed*Math.sin(heading);
    const span=Math.max(4,5*Math.hypot(x,z)/base.speed);
    if(span+age>duration*2/3) return;
    return (q,t)=>{
      const u=Math.min(1,Math.max(0,(t-age)/span)), w=1-u*u*(3-2*u);
      return {...q,x:q.x+w*x,z:q.z+w*z,yaw:q.yaw+w*delta(old.yaw-q.yaw)};
    };
  }

  function plan(plane,now,reduced,glide,refresh,old,atis){
    const {row}=plane.flight;
    // Fill the normal three-minute feed interval, including a first visit
    // midway through a cached report. Don't extrapolate through a long outage.
    const horizon=glide && !reduced && refresh>now && !row.example?
      Math.min(240,Math.max(45,(refresh-row.at)/1000+3)):0;
    const base={...plane.pose};
    const ground=row.alt==='ground' || (!!glide && !reduced && rollingFix(row,base,old,atis,now,horizon));
    if(ground && base.height>0){
      base.height=0;
      base.phase='Ground roll';
    }
    // A stopped aircraft can have a heading too. Only infer travel from
    // the nose direction when the report shows actual ground movement.
    const inferred=ground && row.track==null && row.heading!=null && row.knots>=(horizon?1.5:10) && row.knots<=30;
    const course=inferred?yaw(row.heading):row.track==null?null:yaw(row.track);
    const result={plane,row,ground,base,course,horizon,duration:0,sample:()=>base};
    if(ground){
      result.radius=radius(plane.spec);
      result.stand=row.inferredGate?{gate:row.boardGate,yaw:row.stand.rotY}:gateMatch(plane);
    }
    // Some high-speed exits share a tangent with the runway. Once the
    // fix has moved off the axis and onto a mapped outward leg, a previous
    // straight rollout must not carry it past the junction.
    if(ground && horizon && horizon<=60 && !row.example && row.heading!=null &&
       !old?.departure && row.knots>=12 && row.knots<=45 && now-row.at<5000){
      const pos=point(base), gap=stripDistance(pos);
      if(gap>-16 && gap<55){
        const direction=course??base.yaw;
        const hit=match(pos,direction,[AUS.field.taxiways]);
        const route=hit && hit.score<7 && continueExit(pos,hit,direction);
        if(route){
          const turn={...result,course:direction};
          if(simulateTaxi(turn,hit,glide,horizon,old,atis,route)) return turn;
        }
      }
    }
    // A surface packet can replace the pressure altitude halfway through a
    // rollout. Resolve it before matching a nearby, opposite-facing spur.
    if(ground && horizon && !result.stand && !old?.departure && row.heading!=null &&
       row.knots>=15 && row.knots<=165 && !(row.climb>64) && now-row.at<1000*horizon){
      const direction=course??base.yaw;
      const hit=match(point(base),direction,[AUS.field.runways]);
      if(hit && hit.score<8 && Math.abs(delta(base.yaw-direction))<0.15){
        const {line,sign,offset,length}=hit;
        const station=sign>0?offset:length-offset;
        const ref=line.ref.split('/')[Math.sin(direction)<0?0:1];
        const prior=old && old.t<row.at && row.at-old.t<=240000 &&
          (old.phase==='Landing roll' || old.phase==='Final approach');
        const departuresOnly=atis && now-atis.asOf<5400000 &&
          atis.departures.includes(ref) && !atis.arrivals.includes(ref);
        if(prior || (!departuresOnly && station>1400 && row.knots<=65)){
          const roll=glide.rollout(base,direction);
          if(roll) return {...result,course:direction,touchdown:0,duration:roll.duration,
            sample:t=>({...base,...roll.at(t)})};
        }
      }
    }
    // Heading-only ground packets above taxi speed used to freeze when
    // the roll was unclassified. Coast on a confirmed runway axis without
    // predicting rotation or inventing a departure clearance.
    if(ground && horizon && horizon<=60 && !row.example && !result.stand &&
       course==null && row.heading!=null && row.knots>40 && row.knots<=165 &&
       !old?.departure && now-row.at<5000){
      const hit=match(point(base),base.yaw,[AUS.field.runways]);
      if(hit && hit.score<8){
        const {line,sign,offset,length}=hit;
        const remaining=sign>0?length-offset:offset;
        const direction=at(line.p,offset).dir;
        const heading=Math.atan2(-direction[1]*sign,direction[0]*sign);
        if(remaining>base.speed*5+100 && Math.abs(delta(heading-base.yaw))<0.12){
          const duration=Math.min(21,1.2*(remaining-100)/base.speed);
          const correction=rollOffset(old,base,row,now,heading,duration);
          return {...result,duration,sample:t=>{
            const u=Math.max(0,3*t/duration-2);
            const d=base.speed*(t-u*u*duration/6);
            const q={...base,x:base.x+d*Math.cos(heading),z:base.z-d*Math.sin(heading),speed:base.speed*(1-u)};
            return correction?correction(q,t):q;
          }};
        }
      }
    }
    if(row.example || result.stand || course==null || base.speed<(horizon && ground?0.77:1.28) || reduced) return result;
    const age=Math.max(0,(now-row.at)/1000);
    if(!ground){
      const vertical=(row.climb||0)*0.00508;
      const duration=vertical<0?Math.min(30,(base.height-1)/-vertical):30;
      if(age>=duration) return result;
      result.duration=duration;
      result.sample=t=>({...base,x:base.x+Math.cos(course)*base.speed*t,
        z:base.z-Math.sin(course)*base.speed*t,height:base.height+vertical*t});
      return result;
    }
    if(AUS.steer && age<horizon && row.knots<=40 && !result.stand){
      const start=point(base), disagreement=Math.abs(delta(base.yaw-course));
      let direction=course;
      // Some surface reports give a zero track while the aircraft is
      // pointed down an east-west taxiway. Treat north as valid whenever
      // the pavement supports it. Never override a pushback or crossing.
      if(disagreement>=0.65 && disagreement<2.4 && row.heading!=null &&
          row.knots<=30 && stripDistance(start)>55 && !match(start,course)){
        direction=base.yaw;
      }
      if(Math.abs(delta(base.yaw-direction))<0.65){
        const candidate=match(start,direction,[AUS.field.taxiways]);
        const strict=direction!==course || row.knots<2.5;
        if(candidate && candidate.score<=(strict?3:10) && (!strict || candidate.line.ref)){
          result.course=direction;
          if(simulateTaxi(result,candidate,glide,horizon,old,atis)) return result;
          result.course=course;
        }
      }
    }
    if(age>=(glide?40:14)) return result;
    const start=point(base),path=match(start,course);
    if(!path || (inferred && (path.runway || path.score>5)) || (!path.runway && row.knots>40)) return result;
    const {line,sign,offset,length,runway}=path;
    const speed=base.speed*(runway?1:0.78);
    // Longer estimates are only useful when the measured course matches
    // actual taxi pavement. Do not drift onto a runway from a taxiway.
    const fallback=runway?14:inferred?4:glide?40:8;
    const duration=Math.min(fallback,(sign>0?length-offset:offset)/speed);
    if(age>=duration) return result;
    const noseOffset=delta(base.yaw-course);
    if(Math.abs(Math.sin(noseOffset))>0.7) return result;
    result.taxi=!runway;
    result.label=runway?'':line.ref?'Taxiway '+line.ref+' · estimated':'';
    result.duration=duration;
    result.sample=t=>{
      const meters=t*speed;
      const {p,dir}=at(line.p,offset+meters*sign);
      // Blend away the measured cross-track error without an initial snap.
      const blend=Math.min(1,meters/32);
      const x=base.x+meters*Math.cos(course),z=base.z-meters*Math.sin(course);
      const turn=delta(-Math.atan2(dir[1]*sign,dir[0]*sign)-course);
      return {...base,x:x+(p[0]-x)*blend,z:z+(p[1]-z)*blend,yaw:base.yaw+turn*blend};
    };
    return result;
  }

  // Retime a correction by path length and heading change. A short time
  // between updates must not force an aircraft to race across the ramp.
  function taxiCorrection(join,bounded){
    const steps=Math.max(8,Math.ceil(join.duration*8));
    const times=[0];
    let last=join.at(0);
    const poses=bounded?[last]:null;
    for(let i=1;i<=steps;i++){
      const q=join.at(join.duration*i/steps);
      const meters=dist(point(last),point(q)), turn=Math.abs(delta(q.yaw-last.yaw));
      if(turn>0.55 || meters>10) return;
      poses?.push(q);
      times.push(times[i-1]+Math.max(join.duration/steps,meters/11,turn/0.16));
      last=q;
    }
    return {duration:times[steps],at(t){
      let lo=0,hi=steps;
      while(hi-lo>1){
        const mid=(lo+hi)>>1;
        if(times[mid]<=t) lo=mid;
        else hi=mid;
      }
      const k=Math.min(1,(t-times[lo])/(times[hi]-times[lo]));
      if(!bounded) return join.at(join.duration*(lo+k)/steps);
      // Keep the bounds even when the original curve has a cusp between
      // samples. Evaluating the curve again can flip the nose in one frame.
      const a=poses[lo],b=poses[hi];
      return {...a,x:a.x+k*(b.x-a.x),z:a.z+k*(b.z-a.z),yaw:a.yaw+k*delta(b.yaw-a.yaw)};
    }};
  }

  // Match position and velocity at both ends of a cubic Hermite curve.
  // The velocity is linear plus a quadratic term for the residual distance.
  function taxiCurve(old,here,end,duration,intercept){
    const vx=old.speed*Math.cos(old.yaw), vz=-old.speed*Math.sin(old.yaw);
    const ax=end.speed*Math.cos(end.yaw)-vx, az=-end.speed*Math.sin(end.yaw)-vz;
    const bx=(end.x-old.x)/duration-vx-ax/2, bz=(end.z-old.z)/duration-vz-az/2;
    // Acceleration is linear so its magnitude peaks at an endpoint.
    const limit=intercept?1.5:1;
    if(Math.max(Math.hypot(ax+6*bx,az+6*bz),Math.hypot(ax-6*bx,az-6*bz))>duration*limit) return;
    function at(t){
      const u=t/duration, k=6*u*(1-u);
      const a=vx+ax*u+bx*k,b=vz+az*u+bz*k;
      return {...here,x:old.x+t*(vx+u*(ax/2+bx*(3-2*u))),
        z:old.z+t*(vz+u*(az/2+bz*(3-2*u))),yaw:Math.atan2(-b,a),speed:Math.hypot(a,b)};
    }
    const steps=intercept?24:16, maxSpeed=intercept?Math.max(15.5,old.speed,end.speed):11;
    const maxTurn=(intercept?0.15:0.14)*duration/steps;
    let prev=old;
    for(let i=1;i<=steps;i++){
      const q=at(duration*i/steps);
      if((intercept && q.speed<0.5) || q.speed>maxSpeed || Math.abs(delta(q.yaw-prev.yaw))>maxTurn) return;
      prev=q;
    }
    return at;
  }

  // Meet the prediction on its own clock. Driving to a stale fix first
  // adds the whole correction time to the next report's position error.
  function interceptTaxi(p,old,start){
    if(!p.simulated || !p.horizon || p.horizon>60 || !old.reportedGround ||
       old.departure || old.phase==='Landing roll' || old.height || p.touchdown!=null ||
       p.row.knots>40 || p.row.knots<2.5 || old.speed<0.5 || old.speed>16) return;
    const here=p.sample(start);
    if(dist(point(old),point(here))>260) return;
    for(let duration=3;duration<=42 && start+duration<p.duration;duration++){
      const at=taxiCurve(old,here,p.sample(start+duration),duration,true);
      if(at) return {duration,at,ahead:duration,intercept:true};
    }
  }

  // Meet a moving fix farther along its taxiway. Interpolating to the fix
  // itself makes a moving plane stop at every update, or even roll backward
  // when the last estimate ran ahead. Match both endpoint velocities.
  function rollingTaxi(p,old,start){
    if(!p.lane || !old.reportedGround || old.speed<0.5 ||
       old.speed>11 || old.departure || old.phase==='Landing roll') return;
    const here=p.sample(start), dx=here.x-old.x, dz=here.z-old.z;
    const ux=Math.cos(old.yaw), uz=-Math.sin(old.yaw);
    if(Math.abs(delta(here.yaw-old.yaw))>0.35 || Math.abs(dx*uz-dz*ux)>8 ||
       Math.hypot(dx,dz)>150 || (old.taxiway && old.taxiway!==here.taxiway)) return;
    // Leave enough room to settle onto the centreline, even at walking speed.
    for(let ahead=3;ahead<=35 && start+ahead<p.duration;ahead+=2){
      const end=p.sample(start+ahead), x=end.x-old.x, z=end.z-old.z;
      if(end.taxiway!==here.taxiway || Math.abs(delta(end.yaw-old.yaw))>0.4) return;
      if(x*ux+z*uz<24 || end.speed<0.5) continue;
      const duration=2*Math.hypot(x,z)/(old.speed+end.speed);
      const at=taxiCurve(old,here,end,duration,false);
      if(at) return {duration,at,ahead};
    }
  }

  // When a new observation is around a corner, a free curve across
  // paved ground can miss the taxiway entirely. Route the front wheel
  // between the two poses and let the fuselage follow through the turn.
  function mappedTaxi(p,old,start,glide){
    if(!p.lane || !glide.groundPath || !old.reportedGround || old.phase!=='Taxiing' ||
       old.departure || old.speed<0.5 || old.speed>16) return;
    const end=p.sample(start), arm=noseArm(p.plane.spec);
    const from=shift(old,arm), to=shift(end,arm);
    if(dist(point(from),point(to))<40) return;
    const route=glide.groundPath(from,to);
    if(!route || route.length<3) return;
    // A previous estimate may be off the line. On a straight, give
    // the wheel room to merge instead of swerving to the closest node.
    while(route.length>3){
      const [a,b,c]=route, heading=Math.atan2(b[1]-c[1],c[0]-b[0]);
      if(dist(a,b)>55 || Math.abs(delta(heading-old.yaw))>0.15 ||
         Math.abs(delta(Math.atan2(a[1]-b[1],b[0]-a[0])-old.yaw))<0.17) break;
      route.splice(1,1);
    }
    const line=taxiTrack(route,arm,true);
    if(line.length<40 || line.length>1600 ||
       Math.abs(delta(line.pose(0).yaw-old.yaw))>0.55 ||
       Math.abs(delta(line.pose(line.length).yaw-end.yaw))>0.55) return;
    // Only catch up at higher speed after both poses agree on a straight.
    const fast=p.horizon<=60 && Math.abs(delta(old.yaw-end.yaw))<0.3 && old.taxiway===end.taxiway &&
      Math.abs((old.x-end.x)*Math.sin(end.yaw)+(old.z-end.z)*Math.cos(end.yaw))<6;
    const drive=AUS.steer.drive(line,{from:0,to:line.length,v0:old.speed,v1:end.speed,
      cruise:fast?15.5:11,turn:0.15,brake:1.05,accel:fast?1:0.6});
    const final=line.pose(line.length-arm);
    const correction=delta(end.yaw-Math.atan2(final.z-to.z,to.x-final.x));
    const join={duration:drive.duration,at(t){
      if(t<=0) return {...end,x:old.x,z:old.z,yaw:old.yaw,speed:old.speed};
      const {s,v}=drive.at(t), nose=line.pose(s);
      const rear=s<arm?shift(old,s):line.pose(s-arm);
      let yaw=Math.atan2(rear.z-nose.z,nose.x-rear.x);
      yaw+=correction*Math.max(0,1-(line.length-s)/arm);
      return {...end,...shift({...nose,yaw},-arm),yaw,speed:v};
    }};
    if(p.horizon>60) return join;
    // Reject a mapped detour if the fuselage snaps around a tight bend.
    let last=old;
    for(let t=0;t<drive.duration;){
      const dt=Math.min(0.25,drive.duration-t);
      t+=dt;
      const q=join.at(t);
      if(dist(point(last),point(q))>16*dt+1e-5 || Math.abs(delta(last.yaw-q.yaw))>0.2*dt+1e-5) return;
      last=q;
    }
    return join;
  }

  // Never interpolate across a change of identity.
  function extend(p,glide,now,previous,retry=false){
    const {base,row,course,ground}=p;
    const age=Math.max(0,(now-row.at)/1000);
    if(row.example || age>Math.max(30,p.horizon)) return;
    const old=previous?.get(row.trackId||row.ident);
    const rolling=ground && old?.phase==='Landing roll' && !p.taxi && !p.stand && row.heading!=null;
    if(ground && p.horizon && !p.stand && row.knots<1.5 && row.heading!=null &&
       old?.reportedGround && !old.height && row.at>old.t && row.at-old.t<=240000 &&
       old.phase!=='Landing roll' && stoppedLineup(p,old,now)) return;
    // A missing heading still allows a short correction between two
    // observations away from a runway. Never extrapolate past the fix.
    const shortMove=course==null && ground && p.horizon && p.horizon<=60 && old?.reportedGround &&
      !old.departure && old.phase!=='Landing roll' && row.knots>=2.5 && row.knots<=30 &&
      !p.stand && dist(point(old),point(base))<90 && stripDistance(point(base))>100;
    if(course==null && !rolling && !shortMove) return;
    if(!ground && base.speed>=1.28){
      const way=glide.estimate(row,base.x,base.z,base.height,course,old,p.horizon);
      p.duration=Math.min(240,way.duration);
      if(way.touchdown!=null) p.touchdown=way.touchdown;
      p.sample=t=>({...base,...way.at(t)});
    }
    if(ground && p.duration && !p.simulated){
      // Ease to a stop over the last quarter instead of freezing at taxi speed.
      const sample=p.sample, brake=p.duration/4, coast=p.duration-brake;
      p.sample=t=>sample(t<=coast?t:t-(t-coast)**2/(2*brake));
    }
    if(!old || old.t>=row.at || row.at-old.t>300000) return;
    // A late fix on the same approach must not pull the aircraft backwards
    // or send a landing roll through the gate pushback interpolator.
    if((p.touchdown!=null || rolling) && !old.departure && !(row.climb>200)){
      const handoff=Math.max(0,((old.renderedAt??now)-row.at)/1000);
      const fix=p.sample(Math.min(handoff,p.duration));
      let way=glide.resumeLanding(old,fix,base.speed);
      if(!way && p.horizon && p.horizon<=60 && old.phase==='Landing roll' &&
         p.touchdown===0 && row.knots>40 && old.speed>=base.speed &&
         Math.abs(delta(old.yaw-base.yaw))<0.1 && dist(point(old),point(fix))<100){
        way=glide.rollout(old,old.yaw,base.speed);
      }
      if(way){
        // When the previous estimate is ahead on final, absorb its lead
        // over the remaining approach. Never rewind or slow during flare.
        const lead=(old.x-fix.x)*Math.cos(old.yaw)-(old.z-fix.z)*Math.sin(old.yaw);
        const window=way.touchdown-5;
        const delay=p.horizon && p.horizon<=60 && window>3 && fix.height>0 ?
          Math.min(Math.max(0,lead/base.speed),window*0.12):0;
        p.touchdown=handoff+way.touchdown+delay;
        p.duration=Math.min(240,handoff+way.duration+delay);
        p.sample=t=>{
          const elapsed=Math.max(0,t-handoff);
          const u=delay?Math.min(1,elapsed/(window+delay)):0;
          return {...base,...way.at(elapsed-delay*u*u*(3-2*u))};
        };
        return;
      }
    }
    if((course==null && !shortMove) || (old.height===0)!==ground) return;
    if(ground && Math.hypot(old.x-base.x,old.z-base.z)>(p.horizon?1450:900)) return;
    // A climb prediction can be higher than the next pressure altitude.
    // Ease away the excess as the jet gains height, independently of the
    // much shorter horizontal correction. A reported descent still wins.
    const climbing=!ground && p.touchdown==null && old.phase==='Climbing' && !(row.climb<0);
    // Repeated observations must keep the original transition clock.
    const joinAt=climbing || p.simulated?Math.max(0,((old.renderedAt??now)-row.at)/1000):age;
    if(climbing){
      const predict=p.sample, here=predict(joinAt);
      const gap=old.height-here.height;
      if(gap>0 && dist(point(old),point(here))<=(old.departure?12000:4000) &&
         Math.abs(delta(old.yaw-here.yaw))<1){
        p.sample=t=>{
          const q=predict(t);
          // Smoothstep's peak slope is 1.5. Spreading the correction over
          // twice the gap leaves at least a quarter of the climb rate.
          const u=Math.min(1,Math.max(0,(q.height-here.height)/(2*gap)));
          if(u===1) return q;
          return {...q,height:q.height+gap*(1-u*u*(3-2*u)),phase:row.climb>0?'Climbing':q.phase};
        };
      }
    }
    const sample=p.sample, end=p.duration;
    const taxi=ground && p.horizon;
    const target=Math.min(joinAt,end);
    let join=(!retry && interceptTaxi(p,old,target)) || rollingTaxi(p,old,target) || mappedTaxi(p,old,target,glide);
    if(!join){
      join=glide.join(old,{touchdown:p.touchdown,at:t=>sample(taxi?target:Math.min(t,end))},joinAt);
      if(join && taxi) join=taxiCorrection(join,p.horizon<=60 && row.knots<=40 && old.speed<=21);
    }
    if(join && p.simulated && p.horizon<=60 && !join.ahead){
      const last=join.at(join.duration), fix=sample(target);
      if(dist(point(last),point(fix))>0.1 || Math.abs(delta(last.yaw-fix.yaw))>0.02) return;
    }
    if(!join || (ground && join.duration>(taxi?150:60))) return;
    if(shortMove){
      p.correctingOnly=true;
      p.taxi=true;
    }
    if(p.simulated) p.unjoined={sample,duration:end,stop:p.stop};
    p.intercept=!!join.intercept;
    p.joinEnd=joinAt+join.duration;
    const delay=taxi?join.duration-(join.ahead||0):0;
    p.duration=Math.max(end+delay,p.joinEnd);
    if(taxi && p.duration>240){
      p.duration=240;
      p.stop=false;
    }
    p.sample=t=>t<p.joinEnd?{...base,...join.at(Math.max(0,t-joinAt))}:sample(Math.min(t-delay,end));
  }

  function hold(p){
    p.sample=()=>p.base;
    p.duration=0;
    p.joinEnd=0;
  }

  // A departure may already be turning away by the next three-minute report.
  // Join the runway tangent to the observed course. A short arc-length table
  // keeps the speed continuous as the jet accelerates through the turn.
  function climbPath(start,heading,v0,base,course,row){
    const distance=dist(point(start),point(base));
    // Climb straight through gear retraction before banking away.
    const straight=Math.min(1050,distance*0.28);
    const a=[start.x+straight*Math.cos(heading),start.z-straight*Math.sin(heading)];
    const d=point(base),lead=dist(a,d)*0.4;
    const b=[a[0]+lead*Math.cos(heading),a[1]-lead*Math.sin(heading)];
    const c=[d[0]-lead*Math.cos(course),d[1]+lead*Math.sin(course)];
    function curve(k){
      const u=1-k;
      const value=i=>u*u*u*a[i]+3*u*u*k*b[i]+3*u*k*k*c[i]+k*k*k*d[i];
      const slope=i=>u*u*(b[i]-a[i])+2*u*k*(c[i]-b[i])+k*k*(d[i]-c[i]);
      return {x:value(0),z:value(1),yaw:Math.atan2(-slope(1),slope(0))};
    }
    const n=96, stations=[straight];
    let last=a;
    for(let i=1;i<=n;i++){
      const q=point(curve(i/n));
      stations.push(stations[i-1]+dist(last,q));
      last=q;
    }
    const length=stations[n], v1=base.speed;
    const accelTime=Math.min(55,2*length/(v0+v1));
    const accel=(v1-v0)/accelTime;
    const duration=(length+0.5*(v1-v0)*accelTime)/v1;
    const span=duration-2;
    const rate=Math.min(row.climb*0.00508,2*base.height/span);
    const initial=Math.min(v0*0.16,1.25*base.height/span);
    function at(t){
      if(t>=duration){
        const extra=t-duration;
        return {...base,x:base.x+v1*Math.cos(course)*extra,z:base.z-v1*Math.sin(course)*extra,
          height:base.height+rate*extra,yaw:course,phase:'Climbing',bank:0,
          pitch:Math.atan2(rate,v1)+2*rad};
      }
      const change=Math.min(t,accelTime),speed=v0+accel*change;
      const s=speed*t-0.5*accel*change*change;
      let q,bank=0;
      if(s<straight){
        q={x:start.x+s*Math.cos(heading),z:start.z-s*Math.sin(heading),yaw:heading};
      } else {
        let i=1;
        while(i<n && stations[i]<s) i++;
        const step=stations[i]-stations[i-1], k=(i-1+(s-stations[i-1])/step)/n;
        q=curve(k);
        const turn=delta(curve(Math.min(1,k+0.005)).yaw-curve(Math.max(0,k-0.005)).yaw);
        bank=Math.atan2(-speed*speed*turn,9.81*0.01*n*step)*Math.min(1,(s-straight)/500);
      }
      // Ease off the runway over four seconds, then interpolate to the
      // observed altitude and vertical rate.
      const u=(t<4?t*t/8:t-2)/span;
      const height=base.height*u*u*(3-2*u)+span*u*(1-u)*(initial*(1-u)-rate*u);
      const blend=Math.min(1,t/2);
      const pitch=(0.5+0.5*blend*blend*(3-2*blend))*
        (11*rad+(Math.atan2(rate,v1)-9*rad)*u);
      return {...base,...q,speed,height,pitch,phase:'Climbing',
        bank:Math.max(-25*rad,Math.min(25*rad,bank))*Math.min(1,t/10,(duration-t)/8)};
    }
    return {duration,at};
  }

  function runwayFrame(a,b,width){
    const L=dist(a,b), ux=(b[0]-a[0])/L, uz=(b[1]-a[1])/L;
    return {a,L,ux,uz,heading:Math.atan2(-uz,ux),halfWidth:width/2,
      along:q=>(q.x-a[0])*ux+(q.z-a[1])*uz,
      off:q=>(q.x-a[0])*uz-(q.z-a[1])*ux};
  }

  // A final taxiway spur can carry a moving jet onto the runway between
  // reports. Require the mapped end to meet the departure centreline.
  function lineup(base,course,horizon,frame,confirmed=false,stopAt){
    const {a,ux,uz,heading,along,off,halfWidth}=frame;
    if(!AUS.steer || !(horizon>0) || base.speed>22*0.514444 || course==null ||
       Math.abs(delta(base.yaw-course))>0.45 || dist(point(base),a)>(confirmed?400:200)) return;
    const points=[point(base)], station=along(base);
    let end=station,taxiway;
    if(Math.abs(off(base))<=halfWidth){
      // Already on the strip and finishing the turn, not crossing it.
      const angle=confirmed?1.4:0.65;
      if(station<0 || station>160 || Math.abs(delta(base.yaw-heading))>angle ||
         Math.abs(delta(course-heading))>angle) return;
      const lead=stopAt?Math.min(13,dist(point(base),point(stopAt))/3):13;
      points.push([base.x+lead*Math.cos(base.yaw),base.z-lead*Math.sin(base.yaw)]);
    } else {
      const path=match(point(base),course,[AUS.field.taxiways]);
      if(!path?.line.ref || path.score>7) return;
      const {line,sign,offset,length}=path;
      taxiway=line.ref;
      const left=sign>0?length-offset:offset;
      const [x,z]=line.p.at(sign>0?-1:0);
      end=along({x,z});
      // A confirmed runway report can be a bend ahead of the viewer.
      // Follow the mapped taxiway all the way around that bend. Never
      // infer a departure from parallel traffic alone.
      if(end<0 || end>180 || left>(confirmed?450:230) || Math.abs(off({x,z}))>5 ||
         (!confirmed && off(base)*(uz*Math.cos(course)+ux*Math.sin(course))>=-0.3*Math.abs(off(base)))) return;
      for(let d=6;d<left;d+=6) points.push(at(line.p,offset+sign*d).p);
      points.push([x,z]);
    }
    const s=stopAt?along(stopAt):end+50;
    if(stopAt){
      // An observed stop can fall before the last mapped vertex. Round
      // the corner into that stop instead of overshooting and reversing.
      while(points.length>2 && dist(points.at(-1),a)<85){
        const [x,z]=points.at(-1);
        if(along({x,z})<=s-24) break;
        points.pop();
      }
      if(s-station>30 || Math.abs(off(base))>halfWidth)
        points.push([stopAt.x-ux*14,stopAt.z-uz*14]);
      points.push(point(stopAt));
    } else points.push([a[0]+ux*(s-20),a[1]+uz*(s-20)],[a[0]+ux*s,a[1]+uz*s]);
    const line=AUS.steer.track(points,{radius:30,ease:8,cut:7});
    const v=stopAt?0:4.5;
    const drive=AUS.steer.drive(line,{from:0,to:line.length,v0:base.speed,v1:v,cruise:5.5,turn:0.14});
    if(drive.duration>Math.min(horizon,confirmed?110:65)) return;
    return {s,v,taxiway,stopAt,duration:drive.duration,at(t){
      const {s:d,v:speed}=drive.at(t), q=d?line.pose(d):base;
      const on=along(q)>=0 && Math.abs(off(q))<=halfWidth;
      let yaw=base.yaw+delta(q.yaw-base.yaw)*Math.min(1,d/15);
      if(stopAt) yaw+=delta(stopAt.yaw-yaw)*Math.max(0,1-(line.length-d)/Math.min(15,line.length));
      return {...base,...q,yaw,
        pitch:0,speed,taxiway:on?undefined:taxiway,phase:on?'Lining up':'Taxiing'};
    }};
  }

  // A stationary runway observation often has a nose heading but no
  // track. Finish the mapped turn and brake without inferring a takeoff.
  function stoppedLineup(p,old,now){
    const {base,row}=p;
    const hit=match(point(base),base.yaw,[AUS.field.runways]);
    if(!hit || hit.score>10) return false;
    const {line,sign}=hit, a=line.p.at(sign>0?0:-1), b=line.p.at(sign>0?-1:0);
    const frame=runwayFrame(a,b,line.width), {heading,along,off}=frame;
    if(along(base)>300 || Math.abs(delta(base.yaw-heading))>0.18 || dist(point(old),a)>400) return false;
    if(Math.abs(off(old))<12 && Math.abs(delta(old.yaw-heading))<0.18 && along(old)>=along(base)-1){
      p.sample=()=>({...base,x:old.x,z:old.z,yaw:old.yaw,speed:0});
      return true;
    }
    const pose={...base,x:old.x,z:old.z,yaw:old.yaw,speed:old.speed};
    const turn=lineup(pose,old.yaw,110,frame,true,base);
    if(!turn) return false;
    const start=Math.max(0,((old.renderedAt??now)-row.at)/1000);
    p.lineup=turn;
    p.joinEnd=p.duration=start+turn.duration;
    p.sample=t=>t>=p.duration?base:turn.at(Math.max(0,t-start));
    return true;
  }

  // Catch a departure between sparse reports, or continue an observed roll on
  // an active departure runway. A taxiway queue never grants runway clearance.
  function takeoff(p,old,now,atis,glide){
    const {base,row,ground}=p, age=Math.max(0,(now-row.at)/1000);
    if(p.touchdown!=null || row.example || age>(ground && p.horizon?p.horizon:30) || row.heading==null) return;
    const course=yaw(row.track??row.heading);
    const prior=old?.departure;
    // A repeated packet must not restart a correction or a replay.
    const handoff=Math.max(0,((old?.renderedAt??now)-row.at)/1000);
    const recent=(old?.reportedGround || prior) && old.height===0 && row.at>old.t && row.at-old.t<=240000;
    // The transponder can switch to pressure altitude during rotation.
    // Finish lifting the nose on the same clock, unless braking or turning.
    const rotating=!ground && old?.phase==='Rotating' && base.speed>=old.speed-2 &&
      !(row.climb>300);
    if(prior && (old.height>0 || rotating) && row.at>old.t && row.at-old.t<=(rotating?45000:30000) &&
       (old.renderedAt??now)-prior.liftAt<=25000 && base.height<55 && row.knots>=120 &&
       row.knots>=prior.knots-3 && !(row.climb<0) && Math.abs(delta(course-old.yaw))<0.12 &&
       dist(point(old),point(base))<1400){
      const hit=match(point(base),course,[AUS.field.runways]);
      if(hit && hit.score<16 && hit.line.ref.split('/').includes(prior.ref)){
        const shift=(row.at-old.t)/1000;
        return {ref:prior.ref,liftoff:prior.liftoff-shift,duration:prior.duration-shift,
          continued:true,at:t=>({...prior.at(t+shift),t:row.at})};
      }
    }
    const stopped=ground && row.knots<1.5;
    if(ground){
      if(!Number.isFinite(atis?.asOf) || now-atis.asOf>5400000 || row.knots>165) return;
      // A short refresh can tell us when a stationary jet actually moves.
      // For sparse observations only, estimate a start from the runway itself.
      if(stopped && (p.horizon<90 || old?.height>0 || p.plane.landedAt)) return;
    } else if(!recent || row.at-old.t<60000 || row.knots<110 || row.knots>330 ||
        row.climb<0 || base.height>2400) return;
    const outbound=!ground && row.climb>0 && row.knots>=145 && base.height>=90 &&
      Number.isFinite(atis?.asOf) && now-atis.asOf<=5400000;
    for(const strip of AUS.field.runways){
      const ends=[strip.p[0],strip.p.at(-1)].sort((a,b)=>a[1]-b[1]);
      // After a turn, the previous ground position identifies the end of
      // the strip more reliably than the aircraft's current heading.
      const nearby=outbound?old:ground && row.knots<=22?base:null;
      const south=nearby?dist(point(nearby),ends[0])<dist(point(nearby),ends[1]):Math.sin(course)<0;
      const ref=strip.ref.split('/')[south?0:1];
      const [a,b]=south?ends:ends.reverse(), frame=runwayFrame(a,b,strip.width);
      const {L,ux,uz,heading,along,off}=frame;
      const aligned=Math.abs(delta(course-heading))<=0.12 && Math.abs(delta(base.yaw-heading))<=0.18;
      const station=along(base);
      const beyond=!ground && (!aligned || station>L+3500 || Math.abs(off(base))>65 ||
        row.knots>230 || base.height>550);
      // A taxi prediction may turn onto the final spur long after the
      // observation. Join it before braking, retaining the entire approach.
      const enter=(pose,course,horizon,confirmed)=>lineup(pose,course,horizon,frame,confirmed);
      const confirmed=aligned && Math.abs(off(base))<=13 && station>=0;
      let turn, start=ground?base:old, delay=ground?0:handoff;
      if(ground){
        if(!atis.departures.includes(ref) || p.stand || row.boardGate ||
           (old && !old.reportedGround && !prior && row.at-old.t<240000)) continue;
        // Compare measured speeds, not the faster extrapolated roll.
        const continuing=recent && prior?.ref===ref && row.at-old.t<=30000 &&
          station>=prior.station && row.knots>=prior.knots-3;
        const onAxis=confirmed && station<=(continuing?L-220:1450);
        if(stopped){
          // Require a nose pointed down the active departure centreline,
          // never a holding bay, crossing, shared strip or mid-runway stop.
          if(!onAxis || Math.abs(off(base))>8 || station>300 || atis.arrivals.includes(ref)) continue;
          delay=4;
        }
        if(!onAxis){
          if(atis.arrivals.includes(ref)) continue;
          turn=enter(base,p.course,p.horizon);
          if(!turn && p.simulated && p.stop && !p.exit && row.knots<=22 &&
              p.duration>8 && stripDistance(point(p.sample(p.duration)))<65){
            const approach=p.sample;
            for(const lead of [8,5,3]){
              const t=p.duration-lead, q=approach(t);
              const final=enter(q,q.yaw,p.horizon-t);
              if(!final || !q.taxiway || q.taxiway!==final.taxiway) continue;
              turn={...final,duration:t+final.duration,at:u=>u<t?approach(u):final.at(u-t)};
              break;
            }
          }
          if(!turn) continue;
        }
        const entered=recent && (along(old)<station-12 ||
          (Math.abs(off(old))>strip.width/2+15 && Math.abs(along(old)-station)<120)) && along(old)>-150 &&
          Math.abs(off(old))<240 && along(old)<500 && old.speed<base.speed+6;
        // A first slow observation at the active threshold is enough.
        // Farther down the strip or on a mixed-use runway require evidence.
        const threshold=!atis.arrivals.includes(ref) && station<=300;
        // A fast first report can land between the 900 m cutoff for
        // ordinary movement and the earliest possible rotation point.
        const fastRoll=onAxis && row.knots>=100 && !atis.arrivals.includes(ref) &&
          !(row.climb<0) && !p.plane.landedAt && old?.phase!=='Landing roll';
        if(!turn && !continuing && !threshold && !entered && !fastRoll &&
           (row.knots<45 || atis.arrivals.includes(ref) || station>900)) continue;
        if(recent && Math.abs(off(old))<=strip.width/2 &&
           (prior?prior.knots*0.514444:old.speed)>base.speed+2) continue;
        // A sparse update can catch a previously stationary jet at speed.
        // Start from the wheels the viewer saw, not halfway down the strip.
        if(fastRoll && recent && row.at-old.t>30000 && along(old)>=0 &&
           along(old)<station-12 && Math.abs(off(old))<=13 &&
           Math.abs(delta(old.yaw-heading))<0.18 && old.speed<base.speed){
          start=old;
          delay=handoff;
        }
      } else if(beyond){
        if(!outbound || !atis.departures.includes(ref) || station<2000 ||
           along(old)<-150 || along(old)>1100 || Math.abs(off(old))>300) continue;
        const dx=base.x-a[0], dz=base.z-a[1], range=Math.hypot(dx,dz);
        if(range>(row.at-old.t)/1000*base.speed || range<base.height*4 ||
           (dx*Math.cos(course)-dz*Math.sin(course))<range*0.65 ||
           Math.abs(delta(course-heading))>1.9) continue;
      } else if(station<800 ||
                along(old)<-150 || along(old)>600 || Math.abs(off(old))>230 ||
                station-along(old)>(row.at-old.t)/1000*base.speed) continue;

      // A fresh runway observation can arrive while the displayed jet is
      // still at the hold line. Drive from that pose, even if the report
      // already shows an accelerating or airborne aircraft.
      // Finish the same steering curve when an update catches the jet
      // halfway through a turn. Rebuilding from the new fix would skip
      // the bend, or keep adding another 50 metres of lineup each time.
      let turnElapsed=0;
      if(stopped && p.lineup && p.joinEnd){
        turn=p.lineup;
        delay=handoff;
      } else if(recent && prior?.ref===ref && prior.turn &&
         (old.phase==='Lining up' || (confirmed && old.phase==='Taxiing'))){
        turn=prior.turn;
        delay=handoff;
        turnElapsed=Math.min(turn.duration,Math.max(0,(row.at+delay*1000-prior.turnAt)/1000));
      } else if(recent && (!ground || (p.horizon && station<1450)) &&
          (Math.abs(off(old))>strip.width/2 || old.phase==='Lining up' ||
           (confirmed && Math.abs(delta(old.yaw-heading))>0.18))){
        const fromHold=enter({x:old.x,z:old.z,yaw:old.yaw,speed:old.speed,height:0},old.yaw,110,confirmed);
        if(fromHold){
          turn=fromHold;
          delay=handoff;
        }
      } else if(recent && ground && confirmed && !prior && !stopped && p.horizon &&
          along(old)>=0 && along(old)<300 && Math.abs(off(old))<14 &&
          Math.abs(delta(old.yaw-heading))<=0.18 && old.speed<12){
        start=old;
        delay=handoff;
      }
      const lined=!turn && Math.abs(off(start))<14 && Math.abs(delta(start.yaw-heading))<0.18;
      const s=turn?turn.s:lined?along(start):beyond?135:Math.max(110,along(start)+90);
      const entry={x:a[0]+ux*s,z:a[1]+uz*s,yaw:heading,height:0};
      const bend=(turn || lined)?null:glide.join(start,{at:()=>entry},0);
      if(!turn && !lined && (!bend || bend.duration>25)) continue;
      const taxi=turn?turn.duration-turnElapsed:bend?Math.max(bend.duration,dist(point(start),point(entry))/5.5):0;
      const v0=turn?turn.v:lined?start.speed:0, v1=Math.max(v0,ground?73:Math.min(76,base.speed));
      // Use both speed and distance. Even a fast first observation near
      // the threshold must have room for a visible rotation on the mains.
      const roll=Math.max(2,(v1-v0)/2.2,2*(minimumRoll-s)/(v0+v1));
      const acceleration=(v1-v0)/roll, lift=s+(v0+v1)*roll/2;
      const rollStart=turn?.stopAt || (lined?start:null);
      if(lift>L-220) continue;
      const rise=!ground && row.climb>400?Math.min(row.climb*0.00508,v1*0.2):v1*0.12;
      const arc=beyond?climbPath({x:a[0]+ux*lift,z:a[1]+uz*lift},heading,v1,base,course,row):null;
      const liftoff=delay+taxi+roll;
      // Blend the along-runway error out of an accelerating roll. Bound
      // the correction so even a lagging fix cannot reverse the wheels.
      const drift=ground && lined && recent && prior?.ref===ref && handoff<roll &&
        row.at-old.t<=30000 ? along(old)-s-handoff*(v0+acceleration*handoff/2) : 0;
      const blendTime=Math.min(8,roll-handoff);
      const correct=drift && blendTime>0 && Math.abs(drift)<v0*blendTime/3;
      const fix=arc?liftoff+arc.duration:null;
      // Cover the normal three-minute interval, including the short time
      // between the last position measurement and its receipt by the feed.
      const duration=Math.min(240,arc?fix+30:Math.max(liftoff+90,ground?p.horizon:0));
      return {ref,duration,liftoff,fix,replay:!ground,entry:a,station,knots:row.knots,
        turn,turnAt:row.at+(delay-turnElapsed)*1000,liftAt:row.at+liftoff*1000,at(t){
        if(stopped && !turn && t<delay) return {...base,phase:'Lining up',speed:0,pitch:0};
        const elapsed=Math.max(0,t-delay);
        if(elapsed<taxi){
          if(turn) return {...turn.at(elapsed+turnElapsed),t:row.at,reportedGround:ground};
          const q=bend.at(bend.duration*elapsed/taxi);
          return {...base,...q,phase:'Lining up',pitch:0,speed:0};
        }
        const r=Math.min(roll,elapsed-taxi), air=Math.max(0,elapsed-taxi-roll);
        if(arc && air>0) return arc.at(air);
        let speed=v0+acceleration*r;
        let d=(v0+speed)*r/2+v1*air;
        const k=Math.max(0,1-d/150), lateral=rollStart?off(rollStart)*k*k:0;
        if(correct && t<handoff+blendTime){
          const u=Math.max(0,(t-handoff)/blendTime);
          d+=drift*(1-u*u*(3-2*u));
          speed-=drift*6*u*(1-u)/blendTime;
        }
        const height=rise*(air<4?air*air/8:air-2);
        const rotate=Math.min(1,Math.max(0,(elapsed-taxi-roll+2)/4));
        const pitch=rotate*rotate*(3-2*rotate)*11*rad;
        return {...base,x:a[0]+ux*(s+d)+uz*lateral,z:a[1]+uz*(s+d)-ux*lateral,
          yaw:heading+(rollStart?delta(rollStart.yaw-heading)*k:0),pitch,height,speed,
          phase:air>0?'Climbing':pitch>0?'Rotating':'Takeoff roll'};
      }};
    }
  }

  // A stationary surface report can fall in a grass island. Keep the raw
  // observation intact and reserve the corrected pose before planning traffic.
  function placeStopped(plan,ground,glide){
    const {base,row,radius}=plan;
    if(row.alt!=='ground' || row.knots>=0.5 || row.heading==null || row.example ||
       row.inferredGate || plan.stand || plan.duration || glide.paved(base.x,base.z)) return;
    const hit=match(point(base),base.yaw,[AUS.field.taxiways],45);
    if(!hit || !hit.sign) return;
    const {p,dir}=at(hit.line.p,hit.offset);
    const yaw=Math.atan2(-dir[1]*hit.sign,dir[0]*hit.sign);
    if(stripDistance(p)<radius || !clear(p,radius) || !glide.paved(...p) ||
       ground.some(q=>q!==plan && dist(p,point(q.base))<radius+q.radius)) return;
    const nose=shift({x:p[0],z:p[1],yaw},noseArm(plan.plane.spec));
    if(!glide.paved(nose.x,nose.z)) return;
    Object.assign(base,{x:p[0],z:p[1],yaw,speed:0});
    plan.correctedStop=true;
    plan.label=(hit.line.ref?'Taxiway '+hit.line.ref:'Taxiway')+' · estimated';
  }

  function prepare(planes,now,reduced=false,glide,previous,atis,refresh){
    const plans=Array.from(planes,p=>{
      const {row}=p.flight;
      return plan(p,now,reduced,glide,refresh,previous?.get(row.trackId||row.ident),atis);
    });
    const ground=plans.filter(p=>p.ground);
    if(glide?.paved) for(const p of ground) placeStopped(p,ground,glide);
    // Process each queue from the front. Preserve the order of unrelated
    // movements and the original plan indices used by the viewer.
    const queues=new Map();
    for(const [slot,p] of ground.entries()){
      if(!p.lane) continue;
      const {line,sign}=p.lane;
      const key=sign*(1+AUS.field.taxiways.indexOf(line));
      if(!queues.has(key)) queues.set(key,{slots:[],queue:[]});
      const {slots,queue}=queues.get(key);
      slots.push(slot);
      queue.push(p);
    }
    for(const {slots,queue} of queues.values()){
      queue.sort((a,b)=>a.lane.sign*(b.lane.offset-a.lane.offset));
      for(const [i,p] of queue.entries()){
        ground[slots[i]]=p;
        const lane=p.lane, lead=queue[i-1]?.lane;
        // A slower jet just ahead sets the pace. Approach its speed using
        // the normal braking profile rather than catching it and freezing.
        if(lead && Math.abs(lead.offset-lane.offset)<250)
          lane.cruise=Math.min(lane.cruise,lead.cruise);
        lane.pace(lane.cruise);
      }
    }
    if(glide && !reduced) for(const p of plans) if(!p.correctedStop) extend(p,glide,now,previous);
    // Bin swept positions once per report. Longer centreline predictions
    // would otherwise compare every pair of points on every taxi route.
    const size=2*Math.max(30,...plans.map(p=>radius(p.plane.spec)));
    const cells=new Map(), key=(x,z)=>x*10000+z;
    function reserve(path){
      for(const q of path){
        const id=key(Math.floor(q.pos[0]/size),Math.floor(q.pos[1]/size));
        if(!cells.has(id)) cells.set(id,[]);
        cells.get(id).push(q);
      }
    }
    reserve(ground.map(owner=>({owner,pos:point(owner.base),until:owner.row.at})));
    function blocked(p,pos,arrivalTime,defer){
      function conflict(q){
        if(q.owner===p || dist(pos,q.pos)>=p.radius+q.owner.radius) return false;
        // An aircraft already exiting can be clear of the strip long before
        // touchdown. Check its reserved location at arrival with a time buffer.
        if(arrivalTime && !p.lane && q.owner.exit && q.owner.duration>0 &&
           q.until+15000<arrivalTime) return false;
        // A following aircraft can use pavement its leader has cleared.
        // The stopped endpoint stays reserved, as do crossings and oncoming traffic.
        const lead=q.owner.lane;
        if(arrivalTime && p.lane && lead && lead.line===p.lane.line &&
           lead.sign===p.lane.sign && (lead.offset-p.lane.offset)*lead.sign>0 &&
           q.owner.duration>0 && q.until+4000<arrivalTime) return false;
        if(defer && defer(q.owner)) return false;
        return true;
      }
      const x=Math.floor(pos[0]/size), z=Math.floor(pos[1]/size);
      for(let i=x-1;i<=x+1;i++) for(let j=z-1;j<=z+1;j++){
        const near=cells.get(key(i,j));
        if(near?.some(conflict)) return true;
      }
      return false;
    }
    for(const p of ground){
      const stand=p.stand;
      // Keep proximity separate from occupancy. A conflicting arrival or
      // two aircraft at the same stand must never create a gate shortcut.
      if(stand && p.row.boardGate && p.row.boardGate!==stand.gate){
        p.label='Gate unconfirmed · Position and arrival record disagree';
      } else if(stand && !ground.some(q=>q!==p && q.stand?.gate===stand.gate)){
        p.gate=stand.gate;
        const source=p.row.gateSource||'AUS WebFIDS';
        p.label='Gate '+p.gate+(p.row.inferredGate?' · inferred from '+source:
          p.row.boardGate===p.gate?' · '+source+' arrival':' · estimated');
        if(p.row.heading==null) p.base.yaw=stand.yaw;
      }
      if(!p.label && p.row.knots<2.5 && !p.row.example && !p.duration){
        for(const strip of AUS.field.runways){
          const ends=[strip.p[0],strip.p.at(-1)].sort((a,b)=>a[1]-b[1]);
          const near=ends.findIndex(end=>dist(point(p.base),end)<220);
          if(near<0) continue;
          p.label='Near runway '+strip.ref.split('/')[near]+' · awaiting next report';
          break;
        }
      }
      if(p.touchdown!=null){
        const exit=landingExit(p,glide,blocked,previous);
        if(exit){
          reserve(exit);
          continue;
        }
      }
      if(p.duration) reserveTaxi(p);
    }
    function reserveTaxi(p){
      // Every reported point wins over predictions. Reserve the swept path
      // only after accepting it so a rejected correction never blocks a taxiway.
      const start=p.joinEnd?Math.max(0,(now-p.row.at)/1000):0;
      const step=Math.min(p.joinEnd?0.1:0.5,4/p.base.speed);
      const path=[];
      for(let t=start;t<p.duration+step;t+=step){
        const pos=point(p.sample(Math.min(t,p.duration)));
        const crossing=p.taxi && t>0 && (!p.exit || p.joinEnd) && stripDistance(pos)<p.radius;
        const when=p.lane?p.row.at+t*1000:null;
        if(crossing || !clear(pos,p.radius) || ((p.simulated || p.correctingOnly) && p.joinEnd && !glide.paved(...pos)) || blocked(p,pos,when)){
          if(p.joinEnd && t-step<p.joinEnd) {
            if(p.unjoined){
              // A correction across a wall or an occupied junction must
              // not suppress a safe route starting at the new report.
              Object.assign(p,p.unjoined,{joinEnd:0,unjoined:null});
              // Try the existing routed correction once if a direct
              // intercept would cut a corner or cross reserved traffic.
              if(p.intercept){
                p.intercept=false;
                extend(p,glide,now,previous,true);
              }
              return reserveTaxi(p);
            }
            hold(p);
            path.length=0;
          } else {
            p.duration=Math.max(0,t-step);
            if(p.simulated && p.duration>0){
              // Ease to a stop at the last unoccupied point.
              const end=p.duration, brake=Math.min(8,end,Math.max(0,end-(p.joinEnd||0))), sample=p.sample;
              p.duration=end+brake;
              p.stop=true;
              // The last part now takes up to one braking interval longer.
              // Keep those positions reserved until the leader clears them.
              for(const q of path) if(q.until>p.row.at+(end-brake)*1000) q.until+=brake*1000;
              if(brake) p.sample=t=>{
                const u=Math.min(1,Math.max(0,(t-end+brake)/(2*brake)));
                const q=sample(t-brake*u*u);
                return {...q,speed:q.speed*(1-u)};
              };
            }
          }
          break;
        }
        path.push({owner:p,pos,until:p.row.at+t*1000});
      }
      if(path.length) path.at(-1).until=Infinity;
      reserve(path);
    }
    // Reports take precedence over a guessed touchdown. Check the low
    // approach and rollout against ground traffic and earlier landing paths.
    for(const p of plans){
      if(p.ground || !p.duration || p.sample(p.duration).phase!=='Landing roll') continue;
      p.radius=radius(p.plane.spec);
      const path=[], step=8/p.base.speed;
      let checkedExit=false;
      for(let t=0;t<p.duration+step;t+=step){
        const q=p.sample(Math.min(t,p.duration));
        if(q.height>35) continue;
        // Once down, check the curved exit before the straight fallback.
        // Traffic farther along the strip may be beyond the chosen turn.
        if(!q.height && !checkedExit){
          checkedExit=true;
          const exit=landingExit(p,glide,blocked,previous);
          if(exit){
            reserve(exit);
            break;
          }
        }
        if(blocked(p,point(q),p.row.at+t*1000)){
          hold(p);
          path.length=0;
          break;
        }
        path.push({owner:p,pos:point(q)});
      }
      reserve(path);
    }
    // Live positions and landing traffic have priority over inferred rolls.
    // Reserve each strip once. If the path is unsafe, keep the regular plan.
    const used=new Set();
    // An observed fast roll takes precedence over a speculative lineup.
    const priority=p=>!p.ground?0:p.row.knots>=100?1:2;
    if(glide && !reduced) for(const p of [...plans].sort((a,b)=>priority(a)-priority(b))){
      if(p.correctedStop) continue;
      const old=previous?.get(p.row.trackId||p.row.ident);
      const run=takeoff(p,old,now,atis,glide);
      if(!run || used.has(run.ref) || p.appearAt) continue;
      p.radius=radius(p.plane.spec);
      function reserveRoll(run){
        // A newly observed queue can occupy the previous snapshot's
        // hold line. The replay happened first. Introduce only these new
        // tracks after it clears them, never move an existing plane aside.
        const path=[], waiting=new Map();
        let clearAt;
        function defer(other){
          if(!other.ground || other.stand || other.row.knots>22 || other.takeoff ||
             dist(point(other.base),run.entry)>210 ||
             previous?.has(other.row.trackId||other.row.ident)) return false;
          waiting.set(other,clearAt);
          return true;
        }
        for(let t=0;t<=run.duration;t+=0.1){
          const q=run.at(t);
          if(q.height>35) break;
          const pos=point(q);
          const entry=run.replay && dist(pos,run.entry)<210;
          clearAt=p.row.at+(t+1)*1000;
          if(blocked(p,pos,null,entry && defer) || !glide.paved(q.x,q.z) || !clear(pos,p.radius)) return false;
          path.push({owner:p,pos});
        }
        for(const [other,time] of waiting) other.appearAt=Math.max(other.appearAt||0,time);
        reserve(path);
        return true;
      }
      if(!reserveRoll(run)) continue;
      used.add(run.ref);
      p.takeoff=run;
      p.exit=false;
      p.simulated=false;
      p.stop=false;
      p.duration=run.duration;
      p.sample=t=>{
        const pose=run.at(Math.min(t,run.duration));
        if(!run.continued && !run.replay) pose.departure=run;
        return pose;
      };
      p.label='Runway '+run.ref+' · estimated';
    }
    return plans;
  }
  // Use the same pavement and heading tolerances as the motion planner.
  function pavement(p){
    if(![p.x,p.z,p.yaw].every(Number.isFinite)) return;
    const hit=match(point(p),p.yaw);
    if(!hit?.line.ref) return;
    if(!hit.runway) return {taxiway:hit.line.ref};
    return {runway:hit.line.ref.split('/')[Math.sin(p.yaw)<0?0:1]};
  }
  AUS.tracking={prepare,runwayHint,gateMatch,pavement};
})();

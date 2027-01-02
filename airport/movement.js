// The viewer plays the previous snapshot once the next one is available.
// All times on the wire are milliseconds. Plans sample seconds since row.at.
(() => {
  const {AUS}=window;
  const delay=30000, cadence=25000, rad=Math.PI/180;
  const id=r=>r.trackId||r.ident;
  const clamp=x=>Math.max(0,Math.min(1,x));
  const ease=x=>clamp(x)**2*(3-2*clamp(x));
  const angle=x=>Math.atan2(Math.sin(x),Math.cos(x));

  // Keep the previous observed pose separate from the forecast. Interpolate
  // east/south velocities, using track for travel and heading for the nose.
  function connect(plan,b,start,end,kit,glide,prior){
    if(plan.correctedStop) return plan;
    const p=interpolate(plan,b,start,end,kit,glide,prior);
    const age=(start-plan.row.at)/1000;
    // A second copy of the same fix does not authorize another taxi
    // forecast. Keep the last pose when no newer endpoint is available.
    if(!p.buffered && prior?.reportedGround && prior.t===plan.row.at && age>=25 &&
       !prior.height && plan.row.knots<=40 && !p.stand && !p.takeoff &&
       (!b || b.at===plan.row.at)){
      return {...p,duration:0,sample:()=>({...prior,speed:0,phase:'Stopped on ground'})};
    }
    if(p===plan && !p.ground && p.base.height>0 && p.duration>age){
      // When a pair is missing, the fallback may curve away from the
      // reported heading. Use the actual flight path for the attitude.
      return {...p,sample(t){
        const q=p.sample(t);
        if(q.height<=0 || q.speed<20) return q;
        if(q.phase==='Airborne' && glide?.runwayHeight?.(p.row,q.x,q.z,q.height)===0)
          return {...q,height:0,pitch:0,bank:0,phase:prior?.phase==='Landing roll'?'Landing roll':'Ground roll'};
        const lo=p.sample(Math.max(0,t-.1)),hi=p.sample(Math.min(p.duration,t+.1));
        const dx=hi.x-lo.x,dz=hi.z-lo.z,d=Math.hypot(dx,dz);
        if(d<.1) return q;
        const slope=Math.atan2(hi.height-lo.height,d);
        const pitch=q.phase==='Climbing'?Math.max(.055,Math.min(.21,slope+.045)):q.pitch??.035;
        const from=prior?.height>0?prior.pitch??0:pitch;
        return {...q,yaw:Math.atan2(-dz,dx),pitch:from+(pitch-from)*ease((t-age)/2.5)};
      }};
    }
    // An old ground observation is not a fresh anchor. Use the last
    // displayed position and converge only if taxi speed can cover the gap.
    if(age>5 && prior?.reportedGround && !prior.height && plan.row.alt==='ground' &&
       !plan.stand && !plan.row.inferredGate && plan.row.knots<=40 && prior.speed<21 &&
       prior.t<=plan.row.at && start-prior.t<=60000){
      const q=p.sample(Math.min(age,p.duration));
      const dx=prior.x-q.x,dz=prior.z-q.z,d=Math.hypot(dx,dz);
      const available=p.buffered?(b.at-start)/1000:(end-start)/1000;
      const span=Math.max(6,d/7.5);
      if(d>1 && span<=available && q.speed<=21){
        const travel=Math.atan2(dz,-dx);
        const aligned=d<12 || Math.cos(travel-prior.yaw)>.15 && Math.cos(travel-q.yaw)>.15;
        if(aligned) return {...p,duration:Math.max(p.duration,age+span),sample(t){
          const point=p.sample(Math.min(t,p.duration));
          const f=clamp((t-age)/span),w=1-ease(f);
          if(!w) return point;
          let yaw=point.yaw+w*angle(prior.yaw-q.yaw);
          // During line-up the plane can accelerate before the correction
          // ends. Steer with the corrected path as it reaches runway speed.
          const dt=Math.min(.1,t-age);
          if(dt>0){
            const before=p.sample(Math.min(t-dt,p.duration));
            const dw=w-1+ease(f-dt/span);
            const vx=(point.x-before.x+dw*dx)/dt,vz=(point.z-before.z+dw*dz)/dt;
            yaw+=ease((Math.hypot(vx,vz)-15)/15)*angle(Math.atan2(-vz,vx)-yaw);
          }
          return {...point,x:point.x+w*dx,z:point.z+w*dz,yaw};
        }};
      }
    }
    return p;
  }
  function interpolate(plan,b,start,end,kit,glide,prior){
    const {row:a,base,plane}=plan;
    // A delayed ground report can be the last stationary fix before a
    // takeoff. Bridge one missed interval only with a fresh ground fix.
    const ground=b && a.alt==='ground' && b.alt==='ground';
    const taxi=ground && Math.max(a.knots,b.knots)<=40 && b.at>start;
    const groundPair=ground && (end-b.at<=5000 || (taxi && start-a.at<=cadence));
    // A transponder may change flight number while taxiing. Join only
    // geometry on the same physical track, never flight or gate metadata.
    const renumbered=groundPair && a.trackId && a.trackId===b.trackId &&
      a.ident.slice(0,3)===b.ident.slice(0,3) && Math.max(a.knots,b.knots)<=40 &&
      Math.min(a.knots,b.knots)>=.5;
    if(!b || id(a)!==id(b) || a.type!==b.type || (a.ident!==b.ident && !renumbered) ||
       a.inferredGate || b.inferredGate || a.example || b.example ||
       start-a.at>(groundPair?30000:10000) || end-b.at>(taxi?25000:10000) || a.at>start || b.at>end ||
       b.at-a.at<1000 || b.at-a.at>(groundPair?55000:35000) || end-start>delay) return plan;
    const [x,z]=kit.fromLatLon(b.lat,b.lon);
    // Never interpolate onto grass while waiting to place a stopped fix.
    if(ground && b.knots<.5 && glide?.paved && !glide.paved(x,z)) return plan;
    const dx=x-base.x,dz=z-base.z,D=Math.hypot(dx,dz),T=(b.at-a.at)/1000;
    const va=a.knots*.514444,vb=b.knots*.514444;
    if(Math.max(a.knots,b.knots)<.5 || D<.5 ||
       D>30+T*(Math.max(va,vb)*1.6+3)) return plan;
    const course=Math.atan2(-dz,dx);
    const yaw=h=>h==null?course:(90-h)*rad;
    const direction=r=>yaw(r.track??r.heading);
    const axis=r=>yaw(r.heading??r.track);
    const back=r=>r.alt==='ground' && r.knots<12 && Math.cos(axis(r)-course)<-.65;
    const backwards=back(a)&&back(b);
    function velocity(r,speed){
      const h=direction(r)+(backwards && r.track==null?Math.PI:0);
      const v=Math.min(speed,2*D/T);
      return [Math.cos(h)*v,-Math.sin(h)*v];
    }
    const u=velocity(a,va),v=velocity(b,vb);
    const h0=glide?.runwayHeight?.(a,base.x,base.z,base.height)??base.height;
    const reported=b.alt==='ground'?0:Math.max(1,(b.alt-542)*.3048);
    const nextHeight=glide?.landingHeight(b,x,z,reported)??reported;
    const h1=glide?.runwayHeight?.(b,x,z,nextHeight)??nextHeight;
    const landing=h0>0 && !h1, departing=!h0 && h1>0;
    // Estimate the instant of contact inside a measured transition. The
    // existing runway model supplies timing when its estimate fits the fixes.
    let down=landing ? (plan.touchdown>0 && plan.touchdown<=T ? plan.touchdown :
      Math.min(T,Math.max(1,h0/Math.max(2,-(a.climb||0)*.00508)))) : null;
    // The reported end rate is faster than the average over rotation.
    // When a fast roll already has a pressure fix, the next confirmed
    // climb must not postpone lift until the final seconds of the interval.
    const fastRoll=departing && a.alt!=='ground' && a.knots>=125 && b.climb>300;
    // Integrate a ramp from zero vertical speed into the reported climb.
    // Solve backwards from the first airborne height so it is reached
    // exactly, including across a longer gap between observations.
    const climbTime=departing?h1/Math.max(4,(b.climb||0)*.00508):0;
    const ramp=Math.min(2,climbTime*2,T);
    const lift=departing ? Math.min(fastRoll?3:T,Math.max(0,T-climbTime-ramp/2)) : null;
    const rise=t=>t<ramp?t*t/(2*ramp):t-ramp/2;
    const roll=!h0 && !h1 && (prior?.phase==='Landing roll' ||
      a.knots>40 && (base.phase==='Landing roll' || vb<va-1));
    const run=!h0 && !h1 && !roll && Math.max(a.knots,b.knots)>40 && vb>va+1;
    const yaw0=axis(a),turn=angle(axis(b)-yaw0);
    const coast=Math.max(0,(end-b.at)/1000);
    // A late report on short final may reach touchdown before the poll.
    // Continue the measured approach through the remaining seconds.
    const finalCoast=coast && h1===1 && b.climb<0 && b.track!=null &&
      glide?.estimate?.(b,x,z,h1,direction(b));
    const begin=(start-a.at)/1000;
    // A late report on a straight, steady taxi can continue a little
    // farther if the projected point stays on the mapped pavement.
    const steady=taxi && coast>10 && vb>=4 && Math.abs(vb-va)<3 &&
      Math.cos(direction(b)-course)>.97 && Math.cos(direction(a)-course)>.97;
    let limit=taxi?5:Infinity;
    if(steady && glide?.paved){
      while(limit<Math.min(15,coast) && glide.paved(x+v[0]*(limit+1),z+v[1]*(limit+1))) limit++;
    }
    // Join the outgoing segment at the actual presentation boundary, even
    // when a report was a few seconds old at the time of the poll.
    function horizontal(t){
      const f=clamp(t/T),g=1-f,k=f*f*(3-2*f),s=T*f*g;
      const extra=Math.min(limit,Math.max(0,t-T));
      return [base.x+dx*k+s*(g*u[0]-f*v[0])+v[0]*extra,
              base.z+dz*k+s*(g*u[1]-f*v[1])+v[1]*extra];
    }
    const [jx,jz]=horizontal(begin);
    const gap=prior?Math.hypot(prior.x-jx,prior.z-jz):Infinity;
    const join=prior?.buffered && begin<T && gap<Math.max(15,va*2,taxi && begin>5?(T-begin)*5:0);
    const blend=Math.min(Math.max(6,gap/5),T-begin);
    function displayedPosition(t){
      const point=horizontal(t);
      if(join){
        const w=1-ease((t-begin)/blend);
        point[0]+=w*(prior.x-jx);
        point[1]+=w*(prior.z-jz);
      }
      return point;
    }
    const landingPath=landing && glide?.landingPath?.(a,base.x,base.z,h0,direction(a),x,z);
    if(landingPath){
      // The horizontal interpolation includes braking. Locate contact on
      // that same curve once, so pitch and reversers follow the wheels.
      let lo=0,hi=T;
      for(let i=0;i<16;i++){
        const mid=(lo+hi)/2;
        if(landingPath(...displayedPosition(mid))>0)lo=mid;
        else hi=mid;
      }
      down=hi;
    }
    // Align attitude with the climb, retain a small nose-up angle on final
    // and rotate about the main gear during flare and rollout.
    const slope=Math.atan2(h1-h0,Math.max(D,1));
    const approach=landing || base.phase==='Final approach';
    const climbPitch=Math.max(.055,Math.min(.21,slope+.045));
    const flightPitch=approach ? .035 : h1-h0>10?climbPitch:Math.max(-.045,Math.min(.09,slope+.035));
    const rotation=Math.min(.15,Math.max(.105,climbPitch));
    const initialPitch=departing?Math.min(.21,Math.max(rotation,Math.atan2(h1/rise(T-lift),vb)+.045)):0;
    const priorPitch=prior && (prior.buffered && Math.abs(prior.height-h0)<100 ||
      prior.height>0 && h0>0 && start-prior.t<=60000)?prior.pitch??0:null;
    const flare=landing?Math.min(2,down*.45):0;
    function sample(t){
      if(t>T && finalCoast?.touchdown!=null)
        return {...base,buffered:true,...finalCoast.at(t-T)};
      const f=clamp(t/T),[px,pz]=displayedPosition(t);
      let height=landingPath?landingPath(px,pz):landing?h0*(1-clamp(t/down)):
        departing?h1*rise(Math.max(0,Math.min(T,t)-lift))/rise(T-lift):
        h0+(h1-h0)*f;
      if(landing && !landingPath && t>down-flare && t<down){
        const remaining=(down-t)/flare;
        height*=remaining*(2-remaining);
      }
      const speed=t>=T+limit ? 0 : va+(vb-va)*f;
      const phase=height>0 ? landing || base.phase==='Final approach'?'Final approach':
        departing || h1>h0+10?'Climbing':'Airborne':
        (landing || roll) && speed>12?'Landing roll':
        departing && t>lift-3?'Rotating':run || departing?'Takeoff roll':
        speed>21?'Ground roll':speed<.25?'Stopped on ground':'Taxiing';
      const target=landing ? (.035+.035*ease((t-down+3)/3))*(1-ease((t-down)/3.5)) :
        departing ? rotation*ease((t-lift+3)/3)+(initialPitch-rotation)*ease((t-lift)/ramp) : h0>0 ? flightPitch : 0;
      const pitch=priorPitch==null?target:target+(priorPitch-target)*(1-ease((t-begin)/2.5));
      // Positive yaw turns toward local -Z. Positive roll lowers that wing.
      const yawRate=6*f*(1-f)*turn/T;
      const bank=Math.max(-.35,Math.min(.35,Math.atan(speed*yawRate/9.81)))*ease((height-6)/25);
      // Follow the tangent of the position curve at speed. Keep the reported
      // nose direction at taxi speeds, including tug-assisted pushbacks.
      const rate=6*f*(1-f)/T, a0=(1-f)*(1-3*f), a1=f*(3*f-2);
      const progress=join?clamp((t-begin)/blend):0;
      const dw=join?-6*progress*(1-progress)/blend:0;
      const vx=dx*rate+a0*u[0]+a1*v[0]+(join?dw*(prior.x-jx):0);
      const vz=dz*rate+a0*u[1]+a1*v[1]+(join?dw*(prior.z-jz):0);
      const nose=yaw0+turn*ease(f);
      const facing=nose+ease((Math.hypot(vx,vz)-15)/15)*angle(Math.atan2(-vz,vx)-nose);
      return {...base,x:px,z:pz,
        yaw:facing,height,speed,phase,pitch,buffered:true,
        bank};
    }
    return {plane,row:a,base,ground:!h0,course:yaw0+(backwards?Math.PI:0),
      duration:T+coast,sample,buffered:true,touchdown:down??(roll?0:undefined),
      label:plan.label,gate:plan.gate,stand:plan.stand};
  }

  // Delay the entire roster, including board handoffs. A cold visitor can
  // explore the scene but never sees an aircraft jump back in time.
  function queue(apply,preview){
    let pending=[],timer,offset=0;
    function drain(){
      clearTimeout(timer);
      const now=Date.now()+offset-delay;
      while(pending.length && pending[0].fetched<=now){
        const data=pending.shift();
        apply(data,offset-delay,pending[0]);
      }
      if(pending.length) timer=setTimeout(drain,pending[0].fetched-now);
    }
    return (data,clock=0)=>{
      if(!Number.isFinite(data.fetched) || data.nextRefresh-data.fetched!==cadence ||
         data.gatesOnly || data.preview){
        clearTimeout(timer);
        pending=[];
        return apply(data,clock);
      }
      offset=clock;
      const last=pending.at(-1);
      if(!last || data.fetched-last.fetched>delay){
        pending=(data.history||[]).slice(-2);
        const playhead=Date.now()+offset-delay;
        // Skip an already finished segment without replaying its gate changes.
        while(pending.length>1 && pending[1].fetched<=playhead) pending.shift();
        if(!pending.length || pending[0].fetched>playhead) preview(pending[0]||data,clock);
      }
      if(!last || data.fetched>last.fetched) pending.push(data);
      drain();
      return data.aircraft.length+(data.stands?.length||0);
    };
  }
  AUS.movement={connect,queue,delay};
})();

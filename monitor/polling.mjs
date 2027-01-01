// One ledger per Austin observer. Reserve before network I/O, even on retries.
export const budget=285000;
const day=86400000,minute=60000,lease=30000;
const clock=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Chicago',hourCycle:'h23',hour:'2-digit',minute:'2-digit'});
export function paused(now){
  const hm=clock.format(now);
  return hm>='02:00'&&hm<'04:30';
}
export function plan(previous,now,signal,enabled=true){
  const date=new Date(now),month=date.toISOString().slice(0,7);
  const days=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
  const state={...previous};
  if(state.month!==month){
    state.month=month;
    state.used=0;
  }
  if(signal==='follow'||signal==='explore')state[signal]=now+lease;
  const mode=state.follow>now?'follow':state.explore>now?'explore':'idle';
  const wanted={follow:4,explore:8,idle:60}[mode];
  // Release one day's allocation at UTC midnight, carry forward unused
  // allowance, and protect minute checks through the rest of the day.
  const left=Math.floor(budget*date.getUTCDate()/days)-state.used;
  const remainingSeconds=(day-now%day)/1000;
  // Protect a 12-second stream through midnight even under continuous
  // demand. Keep some headroom for alarm jitter and slower idle periods.
  const reserve=Math.ceil(remainingSeconds/12);
  const limit=left<=Math.ceil(remainingSeconds/60)?60:
    left<=reserve+(state.pace===12?60:10)?12:left<=reserve+300?8:4;
  state.pace=limit;
  const interval=Math.max(wanted,limit);
  const reason=!enabled?'unconfigured':paused(now)?'overnight':state.used>=budget?'monthly budget':left<=0?'daily allocation':null;
  const due=(state.last??0)+interval*1000;
  const poll=!reason&&now>=due;
  if(poll){state.used++;state.last=now;}
  const report=now>=(state.report??0)+minute;
  if(report)state.report=now;
  const next=Math.min(state.report+minute,reason?Infinity:state.last+interval*1000);
  return {state,next,poll,report,summary:{month,used:state.used,budget,mode,reason,
    interval:reason?null:interval,last:state.last,remaining:budget-state.used}};
}

// The transaction also serializes concurrent alarm, cron and viewer wakeups.
// Only the winner can fetch, and no failed request refunds its reservation.
export async function reserve(db,signal,enabled,time=Date.now){
  return db.transaction(async tx=>{
    let prev=await tx.get('polling');
    const now=time();
    if(!prev){
      // Import already-counted observer attempts when upgrading in place.
      const s=await tx.get('summary'),month=new Date(now).toISOString().slice(0,7);
      const used=[s?.today,...(s?.days||[])].filter(d=>d?.date.startsWith(month))
        .reduce((sum,d)=>sum+(d.feeds.adsb?.checks??0),0);
      prev={month,used};
      if(s?.latest?.adsb&&Number.isFinite(Date.parse(s.at)))prev.last=prev.report=Date.parse(s.at);
    }
    const p=plan(prev,now,signal,enabled);
    await tx.put('polling',p.state);
    await tx.put('schedule',p.summary);
    await tx.setAlarm(p.next);
    return p;
  });
}

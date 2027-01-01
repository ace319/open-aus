// Most aircraft switch their transponder off soon after they park. Remember
// where each one stopped until something shows that it has left. The viewer
// still has to match a unique stand in its own 3D geometry before drawing.
const distance=(a,b)=>Math.hypot((a.lat-b.lat)*110860,(a.lon-b.lon)*96210);
const minute=60000;
export const parkedHold=14*60*minute;
// Pushback, taxi and the climb out of range take longer than this, so an
// aircraft cannot leave unseen between two reports. After a longer gap
// nobody can say which ones left, and the memory starts again.
const gap=12*minute;
export function rememberParked(kv,report,earlier=new Map()){
  const {aircraft,asOf}=report;
  const memory=kv.get('parked');
  // Releases before this one saved a bare list, kept for a few minutes.
  const prior=Array.isArray(memory)?memory:memory?.rows||[];
  const checked=Array.isArray(memory)?Math.max(0,...memory.map(r=>r.at)):memory?.asOf||0;
  const next=[], missing=[];
  // Track identifiers change daily. An aircraft that parked before the
  // change is recognized by the identifier it had then.
  const same=(row,old)=>row.trackId===old.trackId || earlier.get(row)===old.trackId || row.ident===old.ident;
  for(const row of aircraft){
    if(!row.trackId || row.alt!=='ground' || row.knots>=1) continue;
    const old=prior.find(r=>same(row,r) && r.type===row.type && distance(r,row)<=8);
    next.push({...row,since:old?.since??row.at});
  }
  if(asOf-checked<=gap) for(const old of prior){
    if(asOf-old.at>=parkedHold) continue;
    // Another aircraft on the same spot means this one has gone. The next
    // gate is about 40 meters away, so a neighbor or a passing taxi is not enough.
    if(aircraft.some(r=>same(r,old) || (r.alt==='ground' && distance(r,old)<20))) continue;
    next.push(old);
    missing.push(old);
  }
  if(next.length || prior.length) kv.put('parked',{asOf,rows:next});
  if(missing.length) Object.assign(report,{recentParked:missing,parkedHold});
}

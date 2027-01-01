import test from 'node:test';
import assert from 'node:assert/strict';
globalThis.window={AUS:{LOOKS:{}}};
await import('../airport/solar.js');
const {position,minute,clock,preview}=window.AUS.solar;
const sun=instant=>position(Date.parse(instant));

test('Austin winter daylight follows the eastern and western horizons, with a dark late evening',()=>{
  const morning=sun('2026-12-27T07:30:00-06:00');
  const noon=sun('2026-12-27T12:30:00-06:00');
  const evening=sun('2026-12-27T17:30:00-06:00');
  assert.ok(morning.x>0 && morning.phase==='Sunrise');
  assert.ok(evening.x<0 && evening.phase==='Sunset');
  assert.ok(noon.z>0 && noon.elevation>36 && noon.elevation<37);
  assert.equal(sun('2026-12-27T21:52:00-06:00').phase,'Night');
  assert.equal(sun('2026-12-27T07:10:00-06:00').phase,'Dawn');
  assert.equal(sun('2026-12-27T17:50:00-06:00').phase,'Dusk');
});
test('summer sun rises north of east and moves continuously across UTC midnight',()=>{
  const early=sun('2026-06-21T06:45:00-05:00');
  assert.ok(early.x>0 && early.z<0 && early.y>0);
  assert.ok(sun('2026-06-21T13:33:00-05:00').elevation>82);
  const t=Date.parse('2026-06-22T00:00:00Z'), a=position(t-1000), b=position(t);
  assert.ok(Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z)<.00008);
  assert.ok(Math.abs(Math.hypot(b.x,b.y,b.z)-1)<1e-9);
});
test('preview stays on the Austin calendar day, including clock changes',()=>{
  for(const day of ['2026-03-08','2026-11-01','2026-12-27','2026-06-21']){
    const localDate=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Chicago'});
    for(const at of [day+'T06:30Z',day+'T22:30Z']){
      const t=Date.parse(at);
      for(const m of [0,60,210,720,1439]){
        const time=preview(t,m);
        assert.equal(localDate.format(time),day);
        assert.equal(minute(time),m);
      }
    }
  }
  assert.match(clock.format(Date.parse('2026-12-28T03:52:00Z')),/9:52 PM CST/);
});

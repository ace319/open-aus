import test from 'node:test';
import assert from 'node:assert/strict';
import {DisplayMovement,playoutDelay} from '../airport/combined-movement.mjs';

globalThis.window={};
for(const file of ['data','field','kit','pieces/roads','pieces/context','pieces/ground','glide','movement'])
  await import('../airport/'+file+'.js');
const A=window.AUS,glide=A.glide(A.field);

// Synthetic airline reports, with distances in metres from the threshold.
// Drive the public display clock including its one-second position filter.
function playback(start,end,rows,hz){
  const length=A.util.dist(start,end),ux=(end[0]-start[0])/length,uz=(end[1]-start[1])/length;
  const track=Math.atan2(ux,-uz)*180/Math.PI;
  const engine=new DisplayMovement({A,glide});
  const fixes=rows.map(([t,s,height,knots,climb])=>{
    const x=start[0]+ux*s,z=start[1]+uz*s;
    return {id:'flight',trackId:'flight',ident:'AAL1',type:'A320',source:'fia',
      t,at:t*1000,received:t+1,x,z,lat:30.202-z/110860,lon:-97.6625+x/96210,
      ground:height===0,alt:height?542+height/.3048:'ground',height,knots,climb,track,heading:track};
  });
  const poses=[];
  for(let i=-2*hz;i<=12*hz;i++){
    const now=i/hz+playoutDelay;
    while(fixes[0]?.received<=now)engine.ingest(fixes.shift());
    const p=engine.frame(now).get('flight');
    if(i<0)continue;
    assert.ok(p,'track lost at '+i/hz);
    poses.push({...p,station:(p.x-start[0])*ux+(p.z-start[1])*uz});
  }
  return poses;
}

test('a late fix aligns the flare and touchdown clock with the displayed position',()=>{
  const {p}=A.field.runways[0],start=p[0],end=p.at(-1),length=A.util.dist(start,end);
  const ux=(end[0]-start[0])/length,uz=(end[1]-start[1])/length;
  const point=s=>({x:start[0]+s*ux,z:start[1]+s*uz});
  const row={ident:'AAL1',type:'A320',at:0,knots:140,alt:620,climb:-750,track:Math.atan2(ux,-uz)*180/Math.PI};
  const plan={row,base:{...point(-180),height:25,phase:'Final approach'}};
  const next={...row,at:13000,alt:'ground',knots:115,climb:0};
  const prior={...point(-110),height:22,buffered:true,pitch:.035};
  const path=A.movement.connect(plan,next,2000,next.at,{fromLatLon:()=>Object.values(point(720))},glide,prior);
  const touch=path.sample(path.touchdown);
  assert.ok(A.util.dist([touch.x,touch.z],start)-350<.02);
  assert.ok(A.util.dist([touch.x,touch.z],start)>=350);
  assert.equal(touch.height,0);
  assert.ok(path.sample(path.touchdown-.1).height>0);
});

for(const {ref,p} of A.field.runways)for(const [start,end] of [[p[0],p.at(-1)],[p.at(-1),p[0]]]){
  const endName=ref.split('/')[start[1]<end[1]?0:1];
  test(endName+' low pressure and a noisy descent rate do not force early contact',()=>{
    const rows=[[-4,-465,42,140,-730],[0,-180,1,138,-1472],[8,376,0,130,0],
      [12,621,0,112,0],[16,832,0,95,0]];
    for(const hz of [20,60]){
      const path=playback(start,end,rows,hz);
      const threshold=path.find(q=>q.station>=0);
      assert.ok(threshold.height>15 && threshold.height<17);
      const index=path.findIndex(q=>!q.height),touch=path[index];
      assert.ok(touch.station>=349 && touch.station<355);
      assert.equal(touch.phase,'Landing roll');
      assert.ok(touch.pitch>.06 && path[index-1].height*hz<.25);
      assert.ok(path[9*hz].pitch>.035 && path[9*hz].pitch<touch.pitch);
      assert.equal(path.at(-1).pitch,0);
      for(const [i,q] of path.entries()){
        if(i)assert.ok(q.height<=path[i-1].height+1e-6);
        if(i>=index)assert.ok(glide.paved(q.x,q.z));
      }
    }
  });
  test(endName+' rotation precedes lift and vertical speed builds into the first climb report',()=>{
    const rows=[[-4,710,0,112,0],[0,960,0,132,0],[8,1565,50,162,2000],
      [12,1905,91,169,2000],[16,2260,132,175,1900]];
    for(const hz of [20,60]){
      const path=playback(start,end,rows,hz);
      const i=path.findIndex(q=>q.height>0);
      assert.equal(path[i-1].phase,'Rotating');
      assert.ok(path[i-1].pitch>.08 && path[i].height*hz<.2);
      assert.ok(Math.abs(path[8*hz].height-50)<.01);
      for(let j=i;j<path.length;j++){
        const rate=(path[j].height-path[j-1].height)*hz;
        assert.ok(rate>=0 && rate<11);
        assert.ok(path[j].pitch>.08);
      }
    }
  });
}

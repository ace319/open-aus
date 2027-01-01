import assert from 'node:assert/strict';
import {validateBox} from './observation-score.mjs';

const priority=item=>({placeholder:3,stylized:2,specific:1,unknown:0}[item.baseline]||0)+(item.confidence==='high'?2:0);
export const pendingFeature=record=>record?.observations?.filter(item=>item.status==='pending')
  .sort((a,b)=>priority(b)-priority(a))[0];
export const done=record=>!!record && !pendingFeature(record);

// IDs stay local. Older receipts remain intact when a photo is explicitly read again.
export function integrate(previous,readings,{model,base,photoHash,at=new Date().toISOString()}){
  assert.ok(Array.isArray(readings) && readings.length<=24);
  const next=structuredClone(previous||{});
  next.observations??=[];
  next.scans??=[];
  const keys=new Set();
  for(const reading of readings){
    const {feature,finding,limits,confidence,basis,box,candidate}=reading;
    assert.match(feature,/^[a-z0-9][a-z0-9-]{2,79}$/);
    assert.ok(!keys.has(feature),'Duplicate feature');
    keys.add(feature);
    assert.ok(['high','medium','low'].includes(confidence));
    assert.ok(['visible','inferred','reported'].includes(basis));
    assert.ok([finding,limits].every(s=>typeof s==='string' && s.length>0 && s.length<=600));
    const prior=next.observations.find(o=>o.feature===feature);
    const supported=candidate && basis==='visible' && confidence!=='low' && box.length===4;
    if(supported) validateBox(box);
    const item={feature,finding,limits,confidence,basis,box,baseline:reading.baseline||'unknown',scan:next.scans.length,
      status:supported?'pending':'held'};
    if(prior){
      // Preserve a proposal even if a later reading calls it missing.
      if(prior.pr) continue;
      const history=prior.history||[];
      const {history:_,...last}=prior;
      next.observations[next.observations.indexOf(prior)]={...item,history:[...history,last]};
    }else next.observations.push(item);
  }
  next.scans.push({at,model,base,photoHash,features:[...keys]});
  return next;
}

export function resolveFeature(record,feature,outcome){
  const next=structuredClone(record);
  const item=next.observations.find(o=>o.feature===feature);
  assert.equal(item?.status,'pending','This feature is no longer pending');
  Object.assign(item,outcome,{status:outcome.pr?'proposed':'held'});
  return next;
}

// Landmark positions in normalized image coordinates. These are independent
// of the feature box used later for the photometric comparison.
export function alignment(landmarks){
  if(!Array.isArray(landmarks)||landmarks.length<2) return null;
  const points=landmarks.map(({name,photo,render})=>{
    assert.ok(name.trim() && photo.length===2 && render.length===2);
    assert.ok([...photo,...render].every(n=>Number.isFinite(n)&&n>=0&&n<=1));
    return {name:name.trim().toLowerCase(),photo,render,
      error:Math.hypot(photo[0]-render[0],photo[1]-render[1])};
  });
  if(!points.some(a=>points.some(b=>a.name!==b.name && ['photo','render'].every(k=>
    Math.hypot(a[k][0]-b[k][0],a[k][1]-b[k][1])>=.15)))) return null;
  return Math.round(1000*Math.sqrt(points.reduce((n,p)=>n+p.error**2,0)/points.length))/1000;
}

export function singleSwatch(patch){
  const lines=patch.split('\n').filter(line=>/^[+-]/.test(line)&&!/^[-+]{3} /.test(line));
  if(lines.length!==2||!patch.startsWith('diff --git a/airport/inside/shops.js b/airport/inside/shops.js\n')) return false;
  const [a,b]=lines.map(l=>l.slice(1));
  const colors=s=>[...s.matchAll(/'#[0-9a-f]{6}'/ig)];
  return colors(a).some(({index:i})=>colors(b).some(({index:j})=>i===j &&
    a!==b && a.slice(0,i)===b.slice(0,i) && a.slice(i+8)===b.slice(i+8)));
}

// Advisory only. No GitHub review or merge credentials are required here.
export function triage({item,scores,error,patch,conflict,attempt,baseline,verdict}){
  const reasons=[];
  const gain=baseline==='placeholder'?'replacement':baseline==='stylized'?'recognition':'refinement';
  if(baseline!==verdict.baseline || !['placeholder','stylized'].includes(baseline))
    reasons.push('Existing detail is specific or baseline is uncertain');
  if(!verdict.approve || !verdict.preservesStyle || !verdict.normalScale || !verdict.recognizable)
    reasons.push('No clear gain at walking scale');
  if(!singleSwatch(patch)) reasons.push('Needs review beyond one shop color');
  if(item.basis!=='visible'||item.confidence!=='high') reasons.push('Evidence is uncertain');
  if(conflict) reasons.push('Conflicting observations');
  if(error==null||error>.08) reasons.push('Camera match is approximate');
  if(attempt!==1) reasons.push('Required refinement');
  const threshold=baseline==='placeholder' ? .8 : .7;
  if(scores.length!==2||!scores.every(s=>s.improved && s.current<=threshold*s.previous))
    reasons.push('No strong improvement in both views');
  return {gain,route:reasons.length?'human':'independent review candidate',reasons};
}

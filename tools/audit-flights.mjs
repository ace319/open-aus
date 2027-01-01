// Read a saved, sanitized /api/aus-traffic response. Never call a provider.
import {readFileSync} from 'node:fs';
globalThis.window={AUS:{}};
for(const file of ['airport/data','airport/route-data','airport/commercial','airport/live','plane/aircraft'])
  await import('../'+file+'.js');
for(const type of ['b737','a320','a220','e175','crj','b767','widebody','bizjet','c208','aus-airlines'])
  await import('../plane/types/'+type+'.js');
const {live}=window.AUS;
const {aircraft}=JSON.parse(readFileSync(process.argv[2]||0,'utf8'));
if(!Array.isArray(aircraft)) throw Error('Expected a saved AUS traffic report');
let flagged=0;
for(const row of aircraft){
  const model=live.model(row), route=live.routeFor(row,{},model?.partner);
  const issues=[];
  if(!model) issues.push('unsupported model');
  else if(model.livery==='house' || model.livery==='skywest') issues.push('check paint');
  if(!route) issues.push('missing route');
  else if(route.uncertain) issues.push('check direction');
  if(issues.length) flagged++;
  console.log(row.ident,row.type,model?.livery||'—',route?.codes||'—',issues.join(', '));
}
console.log(aircraft.length+' aircraft, '+flagged+' to review');

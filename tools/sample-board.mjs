// Local diagnostic only. Never join these IDs to a different day's traffic.
import {readGateCache,publicGates} from '../worker/webfids.mjs';
import {mkdir,appendFile,writeFile} from 'node:fs/promises';
import {setTimeout as wait} from 'node:timers/promises';
const env={WEBFIDS_ENABLED:'aus-turns'},kv=new Map(),ids=new Map();
kv.put=kv.set;
const identify=id=>{
  if(!ids.has(id)) ids.set(id,'board'+ids.size);
  return ids.get(id);
};
const day=process.argv[2]==='--day';
const count=day?1440:Number(process.argv[2]||1);
if(!Number.isInteger(count)||count<1||(!day && count>60)) throw Error('Choose 1 to 60 samples or --day');
await mkdir('.wrangler',{recursive:true});
const start=Date.now(),end=start+count*60000;
const file='.wrangler/aus-board-'+start+'.ndjson';
const status={file,pid:process.pid,start,end,saved:0,failed:0};
const save=()=>writeFile(file+'.status.json',JSON.stringify(status,null,2));
await save();
for(let i=0;i<count;i++){
  if(i) await wait(Math.max(0,start+i*60000-Date.now()));
  const now=Date.now();
  if(now>=end) break;
  i=Math.max(i,Math.floor((now-start)/60000));
  status.lastAttempt=now;
  try{
    // Each scheduled minute is a distinct capture. Avoid a cache hit
    // when the previous timer fired a few milliseconds late.
    kv.delete('ausTurns');
    const cache=await readGateCache(kv,env,now,fetch,identify);
    if(cache?.at!==now) throw Error('No fresh board');
    const {stands}=publicGates(kv,env,now,{aircraft:[],asOf:now,fetched:now},cache);
    await appendFile(file,JSON.stringify({cache,stands})+'\n');
    status.saved++;
    status.lastSuccess=now;
    console.log(file,new Date(now),cache.arrivals.length,cache.display.length,cache.events.length,stands.length);
  }catch(error){
    status.failed++;
    console.warn(new Date(now),error.message);
  }
  await save();
}
status.missed=count-status.saved;
status.finished=Date.now();
await save();

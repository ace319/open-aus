import {History,boardLifetime} from './stream.mjs';
import {reserve} from './polling.mjs';
import {DurableObject,WorkerEntrypoint} from 'cloudflare:workers';
import {sample,record} from './audit.mjs';
import {observation,retain} from './equipment.mjs';
import catalog from './fleet.json';
import {evaluate,actionable} from './findings.mjs';
import start from './Start.java';
import watch from './Watch.java';
const script="set -eu; cd /tmp; mkdir -p aus; cd aus; echo "+btoa(start)+" | base64 -d > Start.java; echo "+btoa(watch)+" | base64 -d > Watch.java; java -Xmx128m Start.java; javac -J-Xmx160m -proc:none -cp kit.jar Watch.java; exec java -Xmx380m -cp kit.jar:. Watch";
export class Swim extends DurableObject{
  watch(c){
    if(this.watching)return;
    this.watching=true;
    this.ctx.waitUntil(c.monitor().then(()=> 'stopped',e=>{
      const msg=String(e);
      return /exit(ed)? (with )?(code |status )?([0-9]+)/i.exec(msg)?.[3] ||
        (/capacity/i.test(msg)?'capacity':'failed');
    }).then(async reason=>{
      this.watching=false;
      await this.ctx.storage.put('exit',{reason,at:Date.now()});
    }));
  }
  async stream(){
    const c=this.ctx.container;
    if(!c.running)return [[],[]];
    const r=await c.getTcpPort(8080).fetch('http://container/stream',{signal:AbortSignal.timeout(4000)});
    return r.ok?r.json():[[],[]];
  }
  async health(){
    const c=this.ctx.container,db=this.ctx.storage,now=Date.now();
    if(!this.env.SWIM_CONFIG){
      if(c.running)await c.destroy();
      return {};
    }
    const failed=msg=>({tais:{error:msg},tfdm:{error:msg}});
    // Updating Worker code does not restart an already running JVM.
    // Change this revision when the embedded consumer changes.
    const revision='events-v1';
    if(c.running && await db.get('revision')!==revision)await c.destroy();
    const last=await db.get('start')||0;
    if(!c.running){
      const retries=await db.get('retries')||0;
      if(now-last<(retries>=3?300000:50000))return failed('startup backoff');
      await db.put('retries',retries+1);
      await db.put({start:now,revision});
      c.start({enableInternet:true,env:{SWIM_CONFIG:this.env.SWIM_CONFIG},entrypoint:['/bin/sh','-c',script]});
      this.watch(c);
      const exit=await db.get('exit');
      return failed(exit?'starting after '+exit.reason:'starting');
    }
    this.watch(c);
    try{
      const r=await c.getTcpPort(8080).fetch('http://container/health',{signal:AbortSignal.timeout(8000)});
      if(!r.ok)throw Error();
      const data=await r.json();
      if(data.tais.connected&&data.tfdm.connected)await db.put('retries',0);
      if(now-last>900000&&Object.values(data).some(v=>!v.connected||v.age>900)){
        await c.destroy();return failed('reconnecting');
      }
      for(const key of ['tais','tfdm'])if(!data[key].connected)data[key]={error:'connection failed'};
      return data;
    }catch{
      if(now-last>240000)await c.destroy();
      return failed('initializing');
    }
  }
}
export class Observer extends DurableObject{
  async equipment(){
    return {records:retain(await this.ctx.storage.get('equipment'))};
  }
  history=new History();
  async restore(){
    const saved=await this.ctx.storage.get(['display','expected']);
    this.history.display=saved.get('display')||{};
    this.expected=saved.get('expected')||{};
  }
  async snapshot(mode){
    const [schedule,faa]=await Promise.all([this.tick('viewer',mode),
      this.env.FAA.getByName('austin').stream().catch(()=>[[],[]])]);
    const snapshot=this.history.read(faa);
    await this.checkDelivery(snapshot);
    return {...snapshot,schedule};
  }
  // Compare actual viewer snapshots with eligible counts at ingestion. Record
  // a missed board once per source refresh, even if it recovers before the audit.
  async checkDelivery({board,now}){
    const missed={};
    for(const name of ['arrivals','departures']){
      const source=this.expected[name];
      if(!source||now-source.at>boardLifetime||board.updated[name]>source.at)continue;
      const delivered=board[name].length;
      if(board.updated[name]===source.at&&delivered===source.count)continue;
      missed[name]={at:source.at,expected:source.count,delivered};
      board.updated[name]=null;
      board[name]=[];
    }
    if(!Object.keys(missed).length)return;
    await this.ctx.storage.transaction(async tx=>{
      const days=await tx.get('delivery')||[];
      const date=new Date(now).toISOString().slice(0,10);
      if(days[0]?.date!==date)days.unshift({date});
      let changed=false;
      for(const [name,miss] of Object.entries(missed)){
        const old=days[0][name];
        if(old?.at===miss.at)continue;
        days[0][name]={...miss,misses:(old?.misses||0)+1};
        changed=true;
      }
      if(changed)await tx.put('delivery',days.slice(0,7));
    });
  }
  async status(){
    const data=await this.ctx.storage.get(['summary','schedule','delivery']);
    const summary=data.get('summary')||{status:'waiting'};
    // Join at read time so overlapping report writes cannot erase a viewer
    // finding. Existing audit clients read today and the previous UTC day.
    for(const report of data.get('delivery')||[]){
      const day=[summary.today,...(summary.days||[])].find(d=>d?.date===report.date);
      if(day)day.delivery=report;
    }
    return {...summary,polling:data.get('schedule')};
  }
  async alarm(){await this.tick('alarm')}
  async tick(trigger='manual',signal){
    const db=this.ctx.storage;
    // Share the first read across concurrent viewer, cron and alarm requests.
    await (this.ready??=this.restore().catch(error=>{this.ready=null;throw error}));
    const job=await reserve(db,signal,!!this.env.FLYITALY_B64);
    const key=job.poll?atob(this.env.FLYITALY_B64):null;
    if(!job.report){
      if(job.poll){
        const {adsb}=await sample(catalog,key,false,this.history);
        this.remember(job.state.last,adsb);
      }
      return job.summary;
    }
    const now=job.state.report;
    const s=await db.get('summary')||{};
    s.trigger=trigger;
    const date=new Date(now).toISOString().slice(0,10);
    if(s.today?.date!==date){
      s.days=[s.today,...(s.days||[])].filter(Boolean).slice(0,7);
      s.today={date,samples:0,feeds:{}};
    }
    const batch=[];
    const [results,faa,previous]=await Promise.all([
      sample(catalog,key,true,this.history,(code,row)=>{
        const item=observation(code,row);
        if(item)batch.push(item);
      }),
      this.env.FAA.getByName('austin').health().catch(()=>this.env.SWIM_CONFIG?
        {tais:{error:'container unavailable'},tfdm:{error:'container unavailable'}}:{}),
      db.get('equipment')
    ]);
    Object.assign(results,faa);
    if(job.poll)this.remember(job.state.last,results.adsb);
    else if(!job.summary.reason && this.recent?.at>now-60000 && this.recent.at<=now)
      results.adsb=this.recent.adsb;
    record(s.today,results);
    s.streak??={};
    for(const [name,r] of Object.entries(results))s.streak[name]=r.error?(s.streak[name]||0)+1:0;
    s.status='running';s.at=new Date(now).toISOString();s.latest=results;
    evaluate(s,now);
    s.actionable=actionable(s);
    const equipment=retain(previous,batch,now);
    const writes={summary:s};
    for(const name of ['arrivals','departures']){
      if(results[name].display)this.expected[name]=results[name].display;
      else if(!this.expected[name]||now-this.expected[name].at>boardLifetime){
        delete this.expected[name];
        delete this.history.display[name];
      }
    }
    writes.display=this.history.display;
    writes.expected=this.expected;
    if(batch.length||equipment.length!==(previous?.length||0))writes.equipment=equipment;
    await db.put(writes);
    return job.summary;
  }
  remember(at,adsb){
    if(!this.recent || at>this.recent.at)this.recent={at,adsb};
  }
}
const observer=env=>env.MONITOR.getByName('austin');
// Only a trusted service binding can request a faster cadence.
export class Demand extends WorkerEntrypoint{
  async snapshot(mode){
    if(mode!=='follow'&&mode!=='explore')throw Error('Invalid demand');
    return observer(this.env).snapshot(mode);
  }
  async pulse(mode){
    if(mode!=='follow'&&mode!=='explore')throw Error('Invalid demand');
    return observer(this.env).tick('viewer',mode);
  }
}
export default {
  async scheduled(_,env){await observer(env).tick('cron')},
  async fetch(req,env){
    if(!env.READ_KEY||req.headers.get('Authorization')!=='Bearer '+env.READ_KEY)return new Response(null,{status:404});
    const path=new URL(req.url).pathname;
    const monitor=observer(env);
    if(path==='/check'&&req.method==='POST')await monitor.tick();
    const result=path==='/equipment'&&req.method==='GET'?await monitor.equipment():
      path==='/status'&&req.method==='GET'?await monitor.status():
      path==='/check'&&req.method==='POST'?await monitor.status():null;
    return Response.json(result,{status:result?200:404,headers:{'cache-control':'private,no-store'}});
  }
};

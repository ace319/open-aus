import { positions } from './positions.mjs';
import { DurableObject } from 'cloudflare:workers';
import { route, snapshot } from './board.mjs';
import { evidence } from './evidence.mjs';
import { readFeed } from './feeds.mjs';

// Parked aircraft go quiet, so the traffic object has to see them arrive and
// leave even when nobody is watching. It shares the visitors' cache and daily
// limit, and stops when TRAFFIC_WATCH is not "true".
const watch=4*60000;
export class AustinBoard extends DurableObject {
  async watch() {
    if(this.env.TRAFFIC_WATCH==='true' && await this.ctx.storage.getAlarm()==null)
      await this.ctx.storage.setAlarm(Date.now()+watch);
  }
  async alarm() {
    if(this.env.TRAFFIC_WATCH!=='true') return;
    try { await this.ctx.blockConcurrencyWhile(() => readFeed(this.ctx.storage.kv,this.env,'traffic')); }
    catch(err) { console.warn('AUS traffic watch failed',err.name); }
    await this.ctx.storage.setAlarm(Date.now()+watch);
  }
  async fetch(request) {
    const feed=new URL(request.url).pathname.slice(1);
    if(feed==='traffic') await this.watch();
    if (feed) return this.ctx.blockConcurrencyWhile(() => readFeed(this.ctx.storage.kv,this.env,feed));
    return this.ctx.blockConcurrencyWhile(() => snapshot(this.ctx.storage.kv, this.env));
  }
}

export default {
  async fetch(request,env) {
    const {pathname}=new URL(request.url);
    if(!pathname.startsWith('/api/'))return route(request,env);
    const response=await api(request,env,pathname);
    const result=new Response(response.body,response);
    result.headers.set('X-Robots-Tag','noindex, nofollow');
    return result;
  }
};

function api(request,env,path) {
  if (path==='/api/evidence'||path.startsWith('/api/evidence/')) return evidence(request,env);
  if (path==='/api/positions') return positions(request,env);
  return route(request,env);
}

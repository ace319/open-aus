import {registerHooks} from 'node:module';

// Exercise the actual Worker entrypoint with synthetic bindings and no live feeds.
export async function observerFixture(t){
  const hooks=registerHooks({
    resolve(id,ctx,next){
      if(id==='cloudflare:workers')return {url:id,shortCircuit:true};
      return next(id,ctx);
    },
    load(url,ctx,next){
      const module=source=>({format:'module',source,shortCircuit:true});
      if(url==='cloudflare:workers')return module('export class DurableObject { constructor(ctx,env){this.ctx=ctx;this.env=env} } export class WorkerEntrypoint {}');
      if(url.endsWith('.java'))return module('export default ""');
      if(url.endsWith('/fleet.json'))return module('export default {}');
      return next(url,ctx);
    }
  });
  t.after(()=>hooks.deregister());
  const {Observer,default:worker}=await import('./index.mjs');
  const db=new Map();
  const storage={
    transaction:fn=>fn(storage),setAlarm:async()=>{},
    get:async k=>structuredClone(Array.isArray(k)?new Map(k.map(i=>[i,db.get(i)])):db.get(k)),
    put:async (k,v)=>{for(const [key,value] of Object.entries(typeof k==='object'?k:{[k]:v}))db.set(key,structuredClone(value))}
  };
  const env={READ_KEY:'fixture',FAA:{getByName:()=>({health:async()=>({}),stream:async()=>[[],[]]})}};
  return {db,env,storage,Observer,worker};
}

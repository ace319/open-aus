// Same-origin viewer only. Keep SWIM and observer metrics off the public wire.
export async function positions(request,env){
  const mode=request.headers.get('X-AUS-Demand');
  if(request.method!=='POST'||request.headers.get('Origin')!==new URL(request.url).origin||
     !['follow','explore'].includes(mode))return new Response(null,{status:404});
  const headers={'Cache-Control':'private, no-store','Cross-Origin-Resource-Policy':'same-origin'};
  try{
    const {now,asOf,board,events,schedule}=await env.OBSERVER.snapshot(mode);
    return Response.json({now,asOf,board,
      events:events.filter(e=>e.source==='fia'||e.source==='board'),
      schedule:{interval:schedule.interval,reason:schedule.reason}
    },{headers});
  }catch{return new Response(null,{status:503,headers})}
}

const headers={'Cache-Control':'private, no-store','X-Robots-Tag':'noindex, nofollow','Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff'};
const deny=()=>new Response(null,{status:404,headers});
export async function valid(key,token,now=Date.now()){
  if(!key||!/^\d{13}\.[a-f0-9]{64}$/.test(token||''))return false;
  const [until,sig]=token.split('.');
  if(+until<=now||+until>now+9*3600000)return false;
  const bytes=new TextEncoder();
  const k=await crypto.subtle.importKey('raw',bytes.encode(key),{name:'HMAC',hash:'SHA-256'},false,['verify']);
  return crypto.subtle.verify('HMAC',k,Uint8Array.from(sig.match(/../g),x=>parseInt(x,16)),bytes.encode('grounds:'+until));
}
export default {
  async fetch(req,env){
    const {pathname:path,origin}=new URL(req.url);
    if(path==='/unlock'&&req.method==='GET')return new Response(`<!doctype html><title>Private Open AUS</title><p>Private link required.</p><script>
      const token=location.hash.slice(1);history.replaceState(null,'','/unlock');
      if(token)fetch('/unlock',{method:'POST',headers:{'X-Preview':token}}).then(r=>{if(r.ok)location.replace('/airport/');else document.querySelector('p').textContent='Link expired.'});
    </script>`,{headers:{...headers,'Content-Type':'text/html;charset=utf-8','Content-Security-Policy':"default-src 'none'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'"}});
    if(path==='/unlock'&&req.method==='POST'){
      const token=req.headers.get('X-Preview');
      if(req.headers.get('Origin')!==origin||!await valid(env.SIGN_KEY,token))return deny();
      return new Response(null,{status:204,headers:{...headers,'Set-Cookie':'__Host-grounds='+token+'; Secure; HttpOnly; SameSite=Strict; Path=/'}});
    }
    const token=req.headers.get('Cookie')?.match(/(?:^|; *)__Host-grounds=([^;]+)/)?.[1];
    if(!await valid(env.SIGN_KEY,token))return deny();
    if(path==='/api/positions'){
      if(req.method!=='POST'||req.headers.get('Origin')!==origin)return deny();
      try{
        const data=await env.OBSERVER.snapshot(req.headers.get('X-AUS-Demand')==='follow'?'follow':'explore');
        return Response.json(data,{headers});
      }catch{return new Response(null,{status:503,headers})}
    }
    if(path.startsWith('/api/')||!['GET','HEAD'].includes(req.method))return deny();
    if(path==='/')return Response.redirect(origin+'/airport/',302);
    const res=await env.ASSETS.fetch(req);
    const out=new Response(res.body,res);
    for(const [k,v] of Object.entries(headers))out.headers.set(k,v);
    return out;
  }
};

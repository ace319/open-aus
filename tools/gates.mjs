// Local preview only. Default to a synthetic turnaround without any provider calls.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {ausBoard,readBoard,displayDepartures,displayArrivals} from '../worker/webfids.mjs';
import {session,pinnedSchedule} from './gate-data.mjs';
import {localPositions} from './local-positions.mjs';
import {feeds,readFeed} from '../worker/feeds.mjs';

const live=process.argv.includes('--live'), combine=session();
// Keep the offline demo available while the live viewer runs separately.
const port=Number(process.env.AUS_GATE_PORT || (live?8798:8797)), host='127.0.0.1:'+port;
const auxiliary=new Map();
async function localFeed(name){
  // Mirror the Worker's per-feed cache, daily budgets and in-flight sharing.
  if(!auxiliary.has(name)){
    const state=new Map();
    auxiliary.set(name,{kv:{get:k=>state.get(k),put:(k,v)=>state.set(k,v)}});
  }
  const cache=auxiliary.get(name);
  const env={[name.toUpperCase()+'_DAILY_LIMIT']:feeds[name].cap};
  if(!cache.pending) cache.pending=readFeed(cache.kv,env,name)
    .then(async r=>({status:r.status,body:await r.text()}))
    .finally(()=>{cache.pending=null;});
  return cache.pending;
}
const types={js:'text/javascript',css:'text/css',html:'text/html',json:'application/json',jpg:'image/jpeg',svg:'image/svg+xml',png:'image/png',mp4:'video/mp4',bin:'application/octet-stream'};
const traffic=localPositions();
let board,updated=0,reading,cached,until=0,start;
async function refreshBoard(now){
  if(reading) return reading;
  if(now-updated<60000) return;
  updated=now;
  reading=readBoard(...ausBoard,now,fetch,7000)
    .then(data=>{board=data;}).finally(()=>{reading=null;});
  return reading;
}
function demoBoard(now){
  start??=now;
  const t=Math.floor((now-start)/60000)*60000+start;
  const gate={operator:'UA',ident:'UA100',type:'B738',registration:'DEMO1',gateIn:'19',from:'IAH',to:'AUS',
    actualIn:new Date(t-60000).toISOString()};
  const out={...gate,from:'AUS',to:'DEN',gateOut:'19',ident:'UA222',scheduledOut:new Date(t+35000).toISOString()};
  const leaving=now-t>=30000;
  return {airport:'AUS',fetched:new Date(now).toISOString(),arrivals:[gate],scheduledDepartures:leaving?[]:[out],
    departures:leaving?[{...out,actualOut:new Date(t+30000).toISOString()}]:[],leaving,t};
}
function demo(now){
  const sample=demoBoard(now),{leaving,t}=sample;
  const data=combine(sample,
    {now,ac:leaving?[{r:'DEMO1',flight:'UAL222',t:'B738',gs:9,track:89,alt_baro:'ground',seen_pos:0,
      lat:30.202-145/110860,lon:-97.6625+(-412+(now-t-30000)*0.0046)/96210}]:[]},now,'Demo board');
  delete data.license;
  return {...data,preview:'demo',source:'Demo'};
}
async function snapshot(now){
  if(!live) return demo(now);
  const [,fix]=await Promise.allSettled([refreshBoard(now),traffic(now)]);
  const at=Date.now();
  const recent=board && at-Date.parse(board.fetched)<120000?board:null;
  if(!recent && !fix.value) throw Error('No data');
  let data;
  try{
    data=combine(recent,fix.value?.raw,at);
    if(fix.value?.source==='adsb.fi'){
      data.source='adsb.fi';
      data.attribution='https://adsb.fi/';
      delete data.license;
    }
  }
  catch(err){ if(!recent) throw err; data=combine(recent,null,at); }
  return {...data,...(recent?{boardSource:'AUS WebFIDS'}:{}),preview:!recent?'traffic':data.source==='Board'?'offline':'both'};
}
createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store');
  if(req.headers.host!==host||req.method!=='GET') return res.writeHead(403).end();
  let path=req.url.split('?')[0];
  if(path==='/') return res.writeHead(302,{location:'/airport/?flights=reports&activity=1&welcome=0'}).end();
  if(path.endsWith('/')) path+='index.html';
  const other=live && /^\/api\/aus-(weather|status|atis)$/.exec(path);
  if(other){
    try{
      const {status,body}=await localFeed(other[1]);
      res.writeHead(status,{'Content-Type':'application/json'}).end(body);
    }catch{res.writeHead(503).end();}
    return;
  }
  if(path==='/api/aus-fids'){
    // Share the position viewer's WebFIDS read, including one already in progress.
    // Only send the same public display fields as the Worker.
    const now=Date.now();
    if(live) await refreshBoard(now).catch(()=>{}); // a recent cached board can survive one missed poll
    const data=live?board:demoBoard(now), asOf=Date.parse(data?.fetched);
    if(!Number.isFinite(asOf) || Date.now()-asOf>=120000) return res.writeHead(503).end();
    const departures=displayDepartures(live?data.departures:data.scheduledDepartures,now);
    res.writeHead(200,{'Content-Type':types.json}).end(JSON.stringify({
      asOf,arrivals:displayArrivals(data.arrivals,now),departures,nextRefresh:live?updated+60000:now+10000
    }));
    return;
  }
  if(path==='/api/aus-traffic'){
    const now=Date.now();
    if(now>=until){
      until=now+(live?30000:10000);
      cached=snapshot(now).then(data=>({...data,fetched:now,nextRefresh:until}));
    }
    try{
      const data=await cached;
      const pin=live && new URL(req.url,'http://'+host).searchParams.get('pin');
      const schedule=pin && data.boardSource && pinnedSchedule(board,pin,now);
      res.writeHead(200,{'Content-Type':types.json}).end(JSON.stringify(schedule?{...data,pinned:schedule}:data));
    }
    catch{res.writeHead(503).end();}
    return;
  }
  try{
    const mime=types[path.split('.').pop()];
    if(!mime || !/^\/[\w./-]+$/.test(path) || path.includes('..')) throw Error();
    const bytes=await readFile(new URL('../dist'+path,import.meta.url));
    res.writeHead(200,{'Content-Type':mime}).end(bytes);
  }catch{res.writeHead(404).end();}
}).listen(port,'127.0.0.1',()=>console.log((live?'Local WebFIDS and ADS-B':'Offline gate demo')+' at http://'+host+'/'));

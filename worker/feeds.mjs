import commercial from '../airport/commercial.js';
import {boardEnabled,readGateCache,publicGates} from './webfids.mjs';
import {receiver} from './receiver.mjs';
import {rememberParked} from './parked.mjs';
import { atis } from './atis.mjs';
// All time windows below are in seconds. Each feed has its own singleton
// Durable Object so visitors share a budget and independent refresh locks.
export const feeds = {
  atis: {url:'https://atis.info/api/KAUS', ttl:600, failure:600, cap:144, parse:atis},
  traffic: {url:'https://api.adsb.lol/v2/point/30.1945/-97.6699/15', ttl:180, failure:300, cap:480, projectCap:960, parse:traffic},
  weather: {url:'https://aviationweather.gov/api/data/metar?ids=KAUS&format=json', ttl:600, failure:300, cap:144, parse:weather},
  status: {url:'https://nasstatus.faa.gov/api/airport-status-information', ttl:300, failure:300, cap:288, parse:status}
};
const avio = {
  url:'https://avioadsb.org/v1/point/30.1945/-97.6699/15',
  ttl:900, failure:900, cap:96,
  parse:(body,now,ids)=>({...traffic(body,now,ids),source:'AvioADSB',license:'CC-BY-NC-4.0',
    attribution:'https://avioadsb.org',licenseUrl:'https://creativecommons.org/licenses/by-nc/4.0/',
    changes:'Filtered to recent airline positions near Austin. Registrations and hex addresses removed.'})
};
const finite = Number.isFinite;
const between = (n,min,max) => finite(n) && n>=min && n<=max;
const text = (s,n=80) => typeof s==='string' ? s.trim().slice(0,n) : '';
const known = new Set('SWA DAL AAL UAL ASA FFT BAW JBU AAY ACA AMX DLH KLM CMP VIV POE SCX WJA CAY SKW ENY EDV JIA RPA ASH QXE PDT'.split(' '));
const airliner = /^(?:B73[789]|B3[89]M|B7[5678]\d|B77W|A3(?:19|20|21|3[023]|5[9K])|A2[01]N|BCS[13]|E(?:70|75[LS]|90|95|295)|CRJ[79])$/;
function traffic(body,now,ids) {
  const {ac,now:asOf}=JSON.parse(body);
  if (!Array.isArray(ac) || !between(asOf,now-30000,now+10000)) throw Error('Invalid observation');
  const tracks=new Map();
  for (const a of ac) {
    const ident=text(a?.flight).toUpperCase();
    if (typeof a?.t!=='string' || !/^[A-Z]{3}\d{1,4}[A-Z]?$/.test(ident) || !known.has(ident.slice(0,3)) ||
        ident===text(a.r).toUpperCase().replace(/[^A-Z0-9]/g,'') || (!airliner.test(a.t) && !Object.hasOwn(commercial.aliases,a.t) && !Object.hasOwn(commercial.substitute,a.t)) ||
        (a.dbFlags & 15) || !between(a.seen_pos,0,30) || !between(a.gs,0,750) ||
        !between(a.lat,29,31) || !between(a.lon,-99,-96)) continue;
    const ground=a.alt_baro==='ground', at=asOf-Math.round(a.seen_pos*1000);
    if (now-at>30000 || (!ground && !between(a.alt_baro,-100,52000))) continue;
    const nm=Math.hypot((a.lat-30.1945)*60,(a.lon+97.6699)*51.86);
    if (nm>(ground?2:15)) continue;
    const heading=[a.true_heading,a.track,a.mag_heading].find(x=>between(x,0,360));
    const row={ident,type:a.t,lat:a.lat,lon:a.lon,alt:a.alt_baro,knots:a.gs,heading:heading??null,at};
    const special=commercial.specialPaint(ident.slice(0,3),a.t,a.r);
    if(special) row.special=special;
    if(ident.startsWith('SKW')){
      // Reduce a known registration to a paint hint before caching or returning data.
      const paint=commercial.skyWestPaint(a.t,a.r,at);
      if(paint) row.paintHint=paint;
    }
    if(between(a.track,0,360)) row.track=a.track;
    const climb=[a.baro_rate,a.geom_rate].find(x=>between(x,-8000,8000));
    if(!ground && climb!=null) row.climb=climb;
    if(typeof a.hex==='string' && /^[a-f0-9]{6}$/i.test(a.hex) && !/^(000000|ffffff)$/i.test(a.hex))
      ids?.set(row,a.hex.toLowerCase());
    if(ids?.board && /^[A-Z0-9-]{4,10}$/i.test(a.r||''))
      ids.set(row,'tail:'+a.r.toUpperCase().replaceAll('-',''));
    tracks.set(ident,tracks.has(ident)?null:row);
  }
  const aircraft=[...tracks.values()].filter(Boolean);
  return {source:'adsb.lol',license:'ODbL-1.0',asOf,aircraft};
}

// The two providers share one traffic object and one rotating key. Addresses
// exist only while parsing the upstream response, never in the cached board.
async function dailyToken(kv,day){
  let secret=kv.get('trackKey');
  if(secret?.day!==day){
    // Keep yesterday's key for one more day, only to recognize an aircraft
    // that parked before the change when it leaves.
    const last=secret?.day===day-1?{last:secret.bytes}:{};
    secret={day,bytes:crypto.getRandomValues(new Uint8Array(32)),...last};
    kv.put('trackKey',secret);
  }
  const signer=async bytes=>{
    const key=await crypto.subtle.importKey('raw',bytes,{name:'HMAC',hash:'SHA-256'},false,['sign']);
    return async value=>{
      const mac=await crypto.subtle.sign('HMAC',key,new TextEncoder().encode(value));
      return Array.from(new Uint8Array(mac,0,12),b=>b.toString(16).padStart(2,'0')).join('');
    };
  };
  const token=await signer(secret.bytes);
  if(secret.last) token.last=await signer(secret.last);
  return token;
}
// Returns yesterday's identifiers by row. They are never cached or sent.
async function identify(report,ids,token){
  const earlier=new Map();
  const seen=new Set(), duplicates=new Set();
  for(const row of report.aircraft){
    const id=ids.get(row);
    if(!id) continue;
    if(seen.has(id)) duplicates.add(id);
    seen.add(id);
  }
  report.aircraft=report.aircraft.filter(row=>!duplicates.has(ids.get(row)));
  await Promise.all(report.aircraft.map(async row=>{
    if(!ids.has(row)) return;
    row.trackId=await token(ids.get(row));
    if(token.last) earlier.set(row,await token.last(ids.get(row)));
  }));
  return earlier;
}

// Centerlines in the airport model's east/south frame, in meters. Keep
// these two segments here so the Worker doesn't load the entire 3D map.
const runways=[
  [-1623.6,-1283.7,-1537.7,2442.3],
  [442,-200.1,504.3,2535.2]
].map(([x,z,x2,z2])=>{
  const length=Math.hypot(x2-x,z2-z);
  return {x,z,length,ux:(x2-x)/length,uz:(z2-z)/length};
});

function runwayActivity(row){
  const ground=row.alt==='ground';
  if(ground && row.knots>=40) return true;
  if(!ground && (row.alt>4500 || row.knots<75 || row.knots>300)) return false;
  const x=(row.lon+97.6625)*96210, z=(30.202-row.lat)*110860;
  const track=row.track??row.heading;
  const angle=track*Math.PI/180, vx=Math.sin(angle), vz=-Math.cos(angle);
  return runways.some(r=>{
    const along=(x-r.x)*r.ux+(z-r.z)*r.uz;
    const lateral=Math.abs((x-r.x)*r.uz-(z-r.z)*r.ux);
    // Include the turn onto the strip. Exclude parallel taxiways.
    if(ground) return (along>=0 && along<=r.length && lateral<45) ||
      (Math.min(Math.abs(along),Math.abs(along-r.length))<130 && lateral<125);
    const direction=vx*r.ux+vz*r.uz;
    if(track==null || Math.abs(direction)<0.96 || lateral>600) return false;
    const station=direction>0?along:r.length-along;
    if(station<0) return station>=-14000 && row.climb<0;
    if(station>r.length) return station<=r.length+8000 && row.climb>0;
    return true;
  });
}

function trafficRefresh(aircraft,now,limit,attempts){
  // A project allowance buys six hours of viewer-driven playback (864
  // requests). Keep the last 60 of 960 for slower coverage.
  if(limit>=900) return attempts<900 ? 25 : feeds.traffic.ttl;
  // Always preserve three-minute coverage until UTC midnight. Save the
  // last accelerated requests for runway activity, ahead of ordinary taxis.
  const regular=feeds.traffic.ttl;
  const reserved=Math.ceil((86400000-now%86400000)/(regular*1000));
  const spare=limit-attempts-reserved;
  if(spare<1) return regular;
  let taxi=false;
  for(const row of aircraft){
    if(row.knots<1.5) continue;
    if(runwayActivity(row)) return spare>=5?15:60;
    if(row.alt==='ground') taxi=true;
  }
  return taxi && spare>=30?30:regular;
}

function weather(body,now) {
  const r=JSON.parse(body).find(x=>x.icaoId==='KAUS');
  if (!r || !between(r.obsTime*1000,now-7200000,now+300000)) throw Error('Old METAR');
  const fields={};
  for (const k of ['wspd','wgst','temp']) if(finite(r[k])) fields[k]=r[k];
  if (r.wdir==='VRB' || between(r.wdir,0,360)) fields.wdir=r.wdir;
  if (finite(r.visib) || typeof r.visib==='string') fields.visib=String(r.visib).slice(0,10);
  const clouds=(r.clouds||[]).filter(c=>/^(FEW|SCT|BKN|OVC|VV)$/.test(c.cover))
    .map(c=>({cover:c.cover,base:between(c.base,0,65000)?c.base:null})).slice(0,6);
  return {source:'Aviation Weather Center',...fields,obsTime:r.obsTime,rawOb:text(r.rawOb,400),wxString:text(r.wxString),fltCat:text(r.fltCat,8),clouds};
}
// NWS also distributes observations independently of the aviation API.
// Convert metric values to the METAR units used by the scene.
export function nws(body,now) {
  const p=JSON.parse(body).properties;
  if (!p?.station?.endsWith('/KAUS')) throw Error('Invalid station');
  const convert=(v,unit,factor)=>v?.unitCode==='wmoUnit:'+unit && finite(v.value)?Math.round(v.value*factor):undefined;
  const clouds=(p.cloudLayers||[]).map(c=>({cover:c.amount,base:convert(c.base,'m',1/0.3048)}));
  const visibility=convert(p.visibility,'m',100/1609.344);
  const data=weather(JSON.stringify([{icaoId:'KAUS',obsTime:Date.parse(p.timestamp)/1000,
    rawOb:p.rawMessage,temp:p.temperature?.value,clouds,wdir:p.windDirection?.value,
    wspd:convert(p.windSpeed,'km_h-1',1/1.852),wgst:convert(p.windGust,'km_h-1',1/1.852),
    visib:visibility==null?undefined:visibility/100}]),now);
  return {...data,source:'National Weather Service'};
}
const backup={url:'https://api.weather.gov/stations/KAUS/observations/latest',parse:nws};
// Read only known FAA list elements. Never return markup or render it as HTML.
function status(xml,now) {
  const tag=(s,name)=>text(new RegExp('<'+name+'>([^<]*)</'+name+'>','i').exec(s)?.[1],220).replaceAll('&amp;','&');
  const asOf=Date.parse(tag(xml,'Update_Time'));
  if (!/<AIRPORT_STATUS_INFORMATION>[\s\S]*<\/AIRPORT_STATUS_INFORMATION>/i.test(xml) ||
      !between(asOf,now-1800000,now+300000)) throw Error('Invalid FAA report');
  const entries=[];
  // The FAA lists each ground stop as a Program inside Ground_Stop_List.
  const stops=xml.replace(/<Ground_Stop_List>([\s\S]*?)<\/Ground_Stop_List>/gi,(_,list)=>list.replace(/<(\/?)Program>/gi,'<$1Ground_Stop>'));
  for(const [,kind,s] of stops.matchAll(/<(Airport|Ground_Delay|Ground_Stop|Delay)>([\s\S]*?)<\/\1>/gi)) {
    const airport=tag(s,'ARPT');
    if (!/^[A-Z0-9]{3,4}$/.test(airport)) continue;
    const common={airport,reason:tag(s,'Reason')};
    if (kind==='Delay') {
      for (const [,direction,delay] of s.matchAll(/<Arrival_Departure\s+Type=["'](Arrival|Departure)["']>([\s\S]*?)<\/Arrival_Departure>/gi)) {
        entries.push({...common,kind:direction+' delays',min:tag(delay,'Min'),max:tag(delay,'Max'),trend:tag(delay,'Trend')});
      }
    } else {
      const name={Airport:'Closure advisory',Ground_Delay:'Ground delay',Ground_Stop:'Ground stop'}[kind];
      entries.push({...common,kind:name,avg:tag(s,'Avg'),reopen:tag(s,'Reopen'),end:tag(s,'End_Time')});
    }
  }
  return {asOf,austin:entries.filter(e=>['AUS','KAUS'].includes(e.airport)),entries};
}
// Report a short, fixed category only. Upstream error pages can echo keys
// or addresses, so never store their content, log it or forward it to a client.
function rejection(code,body){
  if(code===429) return 'rate-limited';
  if(code===401 || code===403) {
    if(/datacent(er|re)|hosting|vpn|proxy|cloud provider/i.test(body)) return 'hosting-restricted';
    if(/invalid|unknown key|not found|malformed|not valid/i.test(body)) return 'credential-rejected';
    if(/expired|revoked|disabled/i.test(body)) return 'credential-inactive';
    if(/ip address|subnet|network|source ip|different ip/i.test(body)) return 'network-restricted';
    if(/cloudflare|access denied|forbidden/i.test(body)) return 'access-denied';
    return 'provider-denied';
  }
  return 'upstream-error';
}
function budget(name,env,policy=feeds[name]) {
  if(name==='fids') return env.WEBFIDS_ENABLED==='aus-turns' ? budget('traffic',env) : 0;
  const n=Number(env[name.toUpperCase()+'_DAILY_LIMIT']);
  // Raising TRAFFIC_DAILY_LIMIT above 480 requires an approved project
  // key and explicit configuration. A key alone never raises the setting.
  const cap=name==='traffic' && env.ADSB_LOL_API_KEY ? policy.projectCap : policy.cap;
  return Number.isSafeInteger(n) && n>0 ? Math.min(n,cap) : 0;
}
function answer(data,status,until,now) {
  const headers={'Cache-Control':'no-store'};
  if(status!==200) headers['Retry-After']=String(Math.max(1,Math.ceil((until-now)/1000)));
  if(data.keyRefused) headers['X-AUS-Key']='refused';
  return Response.json({...data,nextRefresh:until},{status,headers});
}
export function feedRoute(request,env,name) {
  const enabled=budget(name,env)>0;
  if(request.method==='HEAD') return new Response(null,{status:204,headers:{
    'Cache-Control':'no-store',['X-AUS-'+name]:enabled?'enabled':'paused'
  }});
  if(request.method!=='GET') return new Response(null,{status:405,headers:{Allow:'GET, HEAD'}});
  if(!enabled) { const now=Date.now(); return answer({error:'Feed paused'},503,now+300000,now); }
  return env.BOARD.getByName(name==='fids'?'traffic':name).fetch('https://board.internal/'+name);
}
// A short fingerprint tells one key from the next without storing the key.
async function fingerprint(key) {
  if(!key) return '';
  const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(key));
  return [...new Uint8Array(hash).slice(0,6)].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export async function readFeed(kv,env,name,now=Date.now(),load=(url,init)=>fetch(url,init)) {
  const limit=budget(name,env);
  if(!limit) return answer({error:'Feed paused'},503,now+300000,now);
  if(name==='fids'){
    // Same Durable Object, lock and minute cache as traffic. No position request.
    const token=await dailyToken(kv,Math.floor(now/86400000));
    const cache=await readGateCache(kv,env,now,load,token);
    if(!Array.isArray(cache?.display)) return answer({error:'Board unavailable'},503,now+60000,now);
    const departures=cache.display.filter(r=>r.at>=Math.floor(now/60000)*60000);
    const arrivals=(cache.arrivals||[]).filter(r=>r.at>=(Math.floor(now/60000)-30)*60000);
    return answer({asOf:cache.at,arrivals,departures},200,cache.retry,now);
  }
  const key=name==='traffic'?env.ADSB_LOL_API_KEY:'';
  const fallbackLimit=name==='traffic'?budget('avioadsb',env,avio):0;
  const board=name==='traffic' && boardEnabled(env) && env.WEBFIDS_ENABLED;
  const local=name==='traffic' && await receiver(kv,env,now,load,async raw=>{
    const ids=new Map();
    ids.board=board;
    const report=traffic(JSON.stringify(raw),now,ids);
    const earlier=await identify(report,ids,await dailyToken(kv,Math.floor(now/86400000)));
    if(board!=='true') rememberParked(kv,report,earlier);
    return {aircraft:report.aircraft,asOf:report.asOf,recentParked:report.recentParked,parkedHold:report.parkedHold};
  });
  const primary=local || readSource(kv,name,feeds[name],limit,now,load,key,true,board);
  // Fetch the public board alongside positions. Each provider keeps its own
  // retry window, even when a visitor refreshes a gates-only report.
  const gates=()=>dailyToken(kv,Math.floor(now/86400000))
    .then(token=>readGateCache(kv,env,now,load,token));
  const pending=board==='aus-turns'?gates():null;
  let result=await primary;
  const refusal=result.data.keyRefused?result.data.reason:null;
  // Both attempts share the adsb.lol budget. Keep the refusal in the
  // keyed cache so a successful anonymous report cannot mask a new key.
  if(refusal) result=await readSource(kv,name,feeds[name],Math.min(limit,feeds.traffic.cap),now,load,'',false,board);
  if(result.status!==200 && fallbackLimit){
    const backup=await readSource(kv,'avioadsb',avio,fallbackLimit,now,load,'',false,board);
    if(backup.status===200) result=backup;
    else result={status:backup.status,until:Math.min(result.until,backup.until),
      data:{error:'Feed unavailable',reason:result.data.reason||result.data.error,
        fallbackReason:backup.data.reason||backup.data.error}};
  }
  const {status,until}=result;
  let {data}=result;
  const cache=await (pending || (board && status===200 ? gates():null));
  if(cache && status===200){
    // Enrich a copy after the shared ADS-B cache. Turning off permission
    // must remove board-derived gates immediately, even on a cache hit.
    data=publicGates(kv,env,now,structuredClone(data),cache);
  }else if(cache && board==='aus-turns'){
    // A board timestamp is not a position fix. Never invent coordinates or
    // let a long ADS-B cooldown prevent the board from refreshing.
    const report=publicGates(kv,env,now,{
      source:'Board',gatesOnly:true,aircraft:[],asOf:cache.at,fetched:now,
      // Keep the same sanitized provider status available during gate-only
      // operation as during a total outage. Never return upstream bodies.
      positionRetry:until,reason:refusal || data.reason || data.error,
      fallbackReason:data.fallbackReason,...(refusal?{keyRefused:true}:{})
    },cache);
    return answer(report,200,Math.min(cache.retry,until),now);
  }
  // Decorate only this response. Users who remove the refused key should
  // see the actual anonymous result, including any outstanding Retry-After.
  const warning=refusal?{keyRefused:true,...(status===200?{}:{reason:refusal})}:{};
  // Long position cooldowns still apply in readSource. Recheck the board
  // independently so its recovery can end simulation before ADS-B returns.
  const next=board==='aus-turns' && status!==200?Math.min(until,now+60000):until;
  // A visitor arriving just after a refresh needs the two preceding
  // public snapshots to bracket the 30-second playhead. Reuse only
  // consecutive polls within the same board policy and UTC identity day.
  if(name==='traffic' && status===200 && next-data.fetched===25000){
    const saved=kv.get('playback');
    const day=Math.floor(now/86400000);
    const frames=saved?.day===day && saved.board===board ? saved.frames : [];
    if(frames.at(-1)?.fetched!==data.fetched){
      if(data.fetched-frames.at(-1)?.fetched>30000) frames.length=0;
      frames.push({...data,nextRefresh:next});
      if(frames.length>3) frames.shift();
      kv.put('playback',{day,board,frames});
    }
    if(frames.length>1) data={...data,history:frames.slice(0,-1)};
  }
  return answer({...data,...warning},status,next,now);
}

async function readSource(kv,name,spec,limit,now,load,key='',adaptive=true,board=false) {
  const isAvio=spec===avio, aircraft=name==='traffic'||isAvio;
  const anonymous=name==='traffic' && !key;
  const reportKey=isAvio?'avioReport':anonymous?'anonymousReport':'lastReport';
  const budgetKey=isAvio?'avioBudget':'budget';
  const mark=key?await fingerprint(key):'';
  let cached=kv.get(reportKey);
  if(anonymous && !cached){
    // Preserve pre-upgrade network cooldowns. Those records had no mark.
    const legacy=kv.get('lastReport');
    if(legacy?.mark===undefined) cached=legacy;
  }
  if(name==='traffic' && cached){
    const legacyRefusal=cached.mark===undefined && /^credential-/.test(cached.data?.reason);
    if(legacyRefusal || (cached.mark!==undefined && cached.mark!==mark)) cached=null;
  }
  // A provider denial is not a transient outage. Keep it quiet for a day,
  // including when a previously cached denial predates this release.
  if(name==='traffic' && cached?.data?.reason==='access-denied' && cached.status===502 && !cached.denied){
    cached.until=Math.max(cached.until,now+86400000);
    cached.denied=true;
    kv.put(reportKey,cached);
  }
  if(cached && now<cached.until) return cached;
  const day=Math.floor(now/86400000), prior=kv.get(budgetKey);
  const used=prior?.day===day?prior.used:0;
  if (used>=limit) return {data:{error:'Daily limit reached'},status:429,until:(day+1)*86400000};
  let status=502, data={error:'Feed unavailable'},until=now+spec.failure*1000;
  const sources=name==='weather'?[spec,backup]:[spec];
  const headers={'User-Agent':'Open-AUS/1.0 (+https://openausairport.com/)'};
  if(key) headers['x-api-key']=key;
  // The anonymous quota belongs to the entire hosting network. Check the
  // unmetered metadata once a day before requesting positions on this network.
  if(isAvio && kv.get('avioQuotaDay')!==day){
    try {
      const check=await load('https://avioadsb.org/v1/me',{headers,signal:AbortSignal.timeout(1800),redirect:'manual'});
      if([401,403,429].includes(check.status)){
        const delay=check.headers.get('Retry-After');
        const retry=/^\d+$/.test(delay)?now+Number(delay)*1000:Date.parse(delay);
        const denied=check.status!==429;
        const until=Math.max(denied?now+86400000:now+900000,finite(retry)?retry:0);
        const data={error:'Feed unavailable',reason:denied?'access-denied':'rate-limited'};
        const status=denied?502:429;
        kv.put(reportKey,{data,status,until,denied});
        return {data,status,until};
      }
      if(check.ok){
        const {limits}=await check.json();
        if(limits?.remaining===0){
          const reset=finite(limits.resets_in_s)?now+(limits.resets_in_s+1)*1000:(day+1)*86400000;
          const until=Math.max(now+10000,reset);
          const data={error:'Daily limit reached',reason:'rate-limited'};
          kv.put(reportKey,{data,status:429,until});
          return {data,status:429,until};
        }
      }
    } catch { /* The position endpoint enforces its own quota as well. */ }
    kv.put('avioQuotaDay',day);
  }
  let attempts=used,denied=false;
  for(const source of sources){
    if(attempts>=limit) break;
    const cooldown='cooldown:'+source.url;
    const after=kv.get(cooldown)||0;
    if(after>now) continue;
    kv.put(budgetKey,{day,used:++attempts});
    try {
      const r=await load(source.url,{headers,signal:AbortSignal.timeout(name==='weather'?4200:aircraft?4300:9000),redirect:'manual'});
      if(r.ok){
        const ids=aircraft?new Map():null;
        if(ids) ids.board=board;
        const parsed=source.parse(await r.text(),now,ids);
        if(aircraft){
          const earlier=ids.size?await identify(parsed,ids,await dailyToken(kv,day)):undefined;
          if(board!=='true') rememberParked(kv,parsed,earlier);
        }
        if(name==='atis' && parsed.asOf+5400000<=now+10000) throw Error('Expiring ATIS');
        data={...parsed,fetched:now};
        status=200;
        const seconds=name==='traffic' && adaptive
          ? trafficRefresh(parsed.aircraft,now,limit,attempts) : spec.ttl;
        until=now+seconds*1000;
        if(name==='atis') until=Math.min(until,parsed.asOf+5400000);
        break;
      }
      const delay=r.headers.get('Retry-After');
      const retry=/^\d+$/.test(delay)?now+Number(delay)*1000:Date.parse(delay);
      if(finite(retry)) until=Math.max(until,retry);
      if(r.status===429) status=429;
      data.reason=rejection(r.status,await r.text());
      if(isAvio && r.status===429 && !finite(retry)) until=Math.max(until,(day+1)*86400000);
      if(aircraft && (r.status===401 || r.status===403)){
        denied=true;
        until=Math.max(until,now+86400000);
      }
      if(key && (/^credential-/.test(data.reason) || (r.status===401 && data.reason==='provider-denied'))){
        data.keyRefused=true;
        if(data.reason==='provider-denied') data.reason='credential-rejected';
        console.error('Open AUS live positions: adsb.lol refused ADSB_LOL_API_KEY ('+data.reason+'). See "If the key is refused" in docs/CLOUDFLARE.md.');
      }
      console.warn('AUS feed rejected',name,r.status);
    } catch (err) { console.warn('AUS feed failed',name,err.name); }
    // Avoid continually paying for a timeout if the backup works.
    if(name==='weather') kv.put(cooldown,Math.max(until,now+(source===spec?3600000:300000)));
  }
  kv.put(reportKey,{data,status,until,denied,...(name==='traffic'?{mark}:{})});
  return {data,status,until};
}

import {areas, subjects, steps, permission, maxBytes, maxPhotos, batchBytes} from '../evidence/catalog.js';
import {privateJpeg} from './jpeg.mjs';

const headers={'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',
  'Cross-Origin-Resource-Policy':'same-origin'};
const json=(value,status=200)=>Response.json(value,{status,headers});
class Problem extends Error {
  constructor(message,status=400) { super(message); this.status=status; }
}
function check(ok,message='Check the submission fields.',status) {
  if (!ok) throw new Problem(message,status);
}
function field(value,max,min=0) {
  check(typeof value==='string' && value.trim().length>=min && value.length<=max);
  return value.trim();
}
function camera(value) {
  if (!value) return '';
  check(Array.isArray(value) && value.length===6 && value.every(n=>Number.isFinite(n) && Math.abs(n)<100000));
  return JSON.stringify(value.map(Math.round));
}
async function bounded(request,limit) {
  const reader=request.body?.getReader();
  check(reader);
  const chunks=[];
  let total=0;
  for (;;) {
    const {value,done}=await reader.read();
    if (done) break;
    total+=value.length;
    if (total>limit) {
      await reader.cancel();
      throw new Problem('Submission too large.',413);
    }
    chunks.push(value);
  }
  return new Response(new Blob(chunks),{headers:{'Content-Type':request.headers.get('Content-Type')||''}});
}
async function verify(token,env,url,send) {
  const result=await send('https://challenges.cloudflare.com/turnstile/v0/siteverify',{
    method:'POST',body:new URLSearchParams({secret:env.EVIDENCE_TURNSTILE_SECRET,response:field(token,2048,1)})
  });
  const proof=await result.json();
  check(result.ok && proof.success===true && proof.hostname===url.hostname && proof.action==='evidence',
    'Please repeat the spam check.',403);
}
async function submit(request,env,url,send) {
  check(request.headers.get('Origin')===url.origin,'Open the form on this site.',403);
  const body=await bounded(request,batchBytes+32768);
  let form,data;
  try {
    form=await body.formData();
    data=JSON.parse(form.get('record'));
  } catch { throw new Problem('Invalid form.'); }
  const photos=form.getAll('photo');
  const isPhoto=data?.kind==='Photo';
  check(isPhoto ? photos.length>0 && photos.length<=maxPhotos : data?.kind==='Correction' && !photos.length);
  check(data.permission===permission[data.kind],'The submission terms changed. Please reload.');
  check(photos.every(p=>p.type==='image/jpeg' && p.size>0 && p.size<=maxBytes) &&
    photos.reduce((n,p)=>n+p.size,0)<=batchBytes);
  check(Array.isArray(data.dates) && data.dates.length===photos.length);
  const now=new Date().toISOString();
  for (const date of data.dates) {
    check(typeof date==='string' && (!date || (/^\d{4}-\d\d-\d\d$/.test(date) && Number.isFinite(Date.parse(date)) &&
      new Date(date).toISOString().startsWith(date) && date<=now.slice(0,10))),'Invalid capture date.');
  }
  const area=data.area||'Unassigned', subject=data.subject||'Unassigned';
  check(areas.includes(area) && subjects.includes(subject));
  const claim=field(data.claim,600,isPhoto?0:1);
  // Retain the legacy column for existing records. New submissions collect no credit.
  const locator=field(data.locator??'',120);
  const source=field(data.source,500);
  check(!source || (!isPhoto && URL.canParse(source) && new URL(source).protocol==='https:' &&
    !new URL(source).username && !new URL(source).password),'Use a public HTTPS link.');
  const view=camera(data.camera);
  await verify(form.get('token'),env,url,send);
  const db=env.EVIDENCE_DB;
  const ids=Array.from({length:photos.length||1},()=>crypto.randomUUID());
  const batch=ids[0];
  const records=ids.flatMap((id,i)=>[
    db.prepare("INSERT INTO evidence (id,batch,area,subject,kind,observed,claim,locator,limits,edits,credit,source,camera,permission,created) VALUES (?,?,?,?,?,?,?,?,'','',?,?,?,?,?)")
      .bind(id,batch,area,subject,data.kind,data.dates[i]||'',claim,locator,'',source,view,permission[data.kind],now),
    db.prepare("INSERT INTO evidence_events (id,revision,status,note,link,reviewer,checked) VALUES (?,0,'Submitted','','','',?)")
      .bind(id,now)
  ]);
  try {
    for (const [i,photo] of photos.entries()) {
      const clean=privateJpeg(new Uint8Array(await photo.arrayBuffer()));
      check(clean,'Please select a different photo.',415);
      await env.EVIDENCE_PHOTOS.put(ids[i],clean);
    }
    // All records and their permission snapshots commit together.
    await db.batch(records);
  } catch(error) {
    if (isPhoto) await env.EVIDENCE_PHOTOS.delete(ids);
    if (String(error).includes('daily evidence limit')) throw new Problem('Daily limit reached. Try tomorrow.',429);
    throw error;
  }
  return json({id:batch},201);
}

async function reviewerFor(request,env) {
  const auth=request.headers.get('Authorization')||'';
  const expected='Bearer '+env.EVIDENCE_REVIEW_KEY;
  const encode=s=>new TextEncoder().encode(s);
  if (env.EVIDENCE_REVIEW_KEY?.length>=32 && encode(auth).length===encode(expected).length &&
    crypto.subtle.timingSafeEqual(encode(auth),encode(expected))) return 'verde88';
  // Only the fingerprint of a random 256-bit key is deployed for Ace.
  const fingerprint=env.ACE_REVIEW_SHA256;
  if (/^[0-9a-f]{64}$/.test(fingerprint) && /^Bearer [A-Za-z0-9_-]{43}$/.test(auth)) {
    const digest=await crypto.subtle.digest('SHA-256',encode(auth.slice(7)));
    const bytes=Uint8Array.from(fingerprint.match(/../g),pair=>parseInt(pair,16));
    if (crypto.subtle.timingSafeEqual(digest,bytes)) return 'Ace Dowling';
  }
  throw new Problem('Reviewer access required.',401);
}

async function review(request,env,url,path) {
  const reviewer=await reviewerFor(request,env);
  const db=env.EVIDENCE_DB, params=url.searchParams;
  if (path==='/library' && request.method==='GET') {
    const filters=[], args=[];
    for (const key of ['area','subject','status']) {
      if (params.get(key)) { filters.push(key+'=?'); args.push(field(params.get(key),80)); }
    }
    if (params.get('q')) {
      filters.push("instr(lower(batch||' '||id||' '||claim||' '||credit||' '||locator||' '||limits),lower(?))>0");
      args.push(field(params.get('q'),100));
    }
    const offset=Number(params.get('offset')||0);
    check(Number.isSafeInteger(offset) && offset>=0);
    const clause=filters.length?' WHERE '+filters.join(' AND '):'';
    const {results}=await db.prepare('SELECT id,area,subject,kind,claim,status,created FROM evidence_library'+clause+
      ' ORDER BY created DESC,id LIMIT 26 OFFSET ?').bind(...args,offset).all();
    return json({items:results.slice(0,25),more:results.length>25,reviewer});
  }
  const match=/^\/library\/([a-f0-9-]{36})(\/photo)?$/.exec(path);
  check(match,'Not found.',404);
  const id=match[1];
  const row=await db.prepare('SELECT * FROM evidence_library WHERE id=?').bind(id).first();
  check(row,'Not found.',404);
  if (request.method==='GET') {
    if (match[2]) {
      check(row.kind==='Photo' && row.status!=='Rejected','Not found.',404);
      const file=await env.EVIDENCE_PHOTOS.get(id);
      check(file,'Photo unavailable.',404);
      return new Response(file.body,{headers:{...headers,'Content-Type':'image/jpeg','Content-Security-Policy':"default-src 'none'; sandbox"}});
    }
    const history=await db.prepare('SELECT * FROM evidence_events WHERE id=? ORDER BY revision').bind(id).all();
    return json({...row,history:history.results});
  }
  check(!match[2] && request.method==='POST','Method not allowed.',405);
  let data;
  const body=await bounded(request,8192);
  try { data=await body.json(); } catch { throw new Problem('Invalid review.'); }
  check(data && data.revision===row.revision,'Reload the record before reviewing.',409);
  check(steps[row.status].includes(data.status));
  const link=field(data.link,200);
  check((!link && !['Modeled','Verified'].includes(data.status)) ||
    /^https:\/\/github\.com\/ace319\/(?:open-aus|aus-live)\/(pull\/[1-9]\d*|commit\/[0-9a-f]{7,40})$/.test(link),
    'Link the AUS pull request or commit.');
  const area=data.area??row.area, subject=data.subject??row.subject;
  check(areas.includes(area) && subjects.includes(subject));
  check(['Rejected','Reviewed'].includes(data.status) || (area!=='Unassigned' && subject!=='Unassigned'),
    'Assign a location and detail before acceptance.');
  const result=await db.prepare('INSERT OR IGNORE INTO evidence_events VALUES (?,?,?,?,?,?,?,?,?)')
    .bind(id,row.revision+1,data.status,field(data.note,800,3),link,reviewer,new Date().toISOString(),area,subject).run();
  check(result.meta.changes===1,'Another reviewer updated this record. Reload it.',409);
  if (data.status==='Rejected' && row.kind==='Photo') await env.EVIDENCE_PHOTOS.delete(id);
  return json({id});
}

export async function evidence(request,env,send=fetch) {
  const url=new URL(request.url), path=url.pathname.slice('/api/evidence'.length);
  const ready=!!(env.EVIDENCE_DB && env.EVIDENCE_PHOTOS && env.EVIDENCE_REVIEW_KEY?.length>=32);
  const open=ready && env.EVIDENCE_SITE_KEY && env.EVIDENCE_TURNSTILE_SECRET;
  try {
    if (path==='/config' && request.method==='GET') return json({siteKey:open?env.EVIDENCE_SITE_KEY:null});
    check(ready,'Evidence library offline.',503);
    if (path==='' && request.method==='POST') {
      check(open,'Submissions are paused.',503);
      return await submit(request,env,url,send);
    }
    return await review(request,env,url,path);
  } catch(error) {
    if (error instanceof Problem) return json({error:error.message},error.status);
    return json({error:'Service unavailable. Check the record before retrying.'},503);
  }
}

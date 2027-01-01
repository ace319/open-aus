// Run from a dedicated checkout. Only this process needs the private library key.
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {existsSync, mkdirSync, readFileSync, writeFileSync, unlinkSync, renameSync,lstatSync,readdirSync} from 'node:fs';
import {join,resolve} from 'node:path';
import {reviewPhoto,readPhoto} from './photo-agent.mjs';
import {done,integrate,pendingFeature,resolveFeature} from './photo-observations.mjs';
import {homedir} from 'node:os';
import {pathToFileURL} from 'node:url';
import assert from 'node:assert/strict';
import {permission} from '../evidence/catalog.js';

const repo='ace319/open-aus';
const library='https://aus-live.aus-live.workers.dev/api/evidence/library';
const home=process.env.OPEN_AUS_STATE_DIR || join(process.env.LOCALAPPDATA || join(homedir(),'.local','state'),'OpenAUS','proposals');
assert.ok(!resolve(home).toLowerCase().startsWith(process.cwd().toLowerCase()),'Private storage must be outside the checkout');
const digest=data=>createHash('sha256').update(data).digest('hex');
const run=(cmd,...args)=>execFileSync(cmd,args,{encoding:'utf8',maxBuffer:16*1024*1024}).trim();
const git=(...args)=>run('git',...args);
const gh=(...args)=>run('gh','pr',...args,'--repo',repo);
const node=(...args)=>execFileSync(process.execPath,args,{stdio:'inherit'});
const json=path=>JSON.parse(readFileSync(path,'utf8'));
function save(path,value){
  writeFileSync(path+'.tmp',JSON.stringify(value,null,2),{mode:0o600});
  renameSync(path+'.tmp',path);
}
function credential(){
  if(process.env.OPEN_AUS_REVIEW_KEY) return process.env.OPEN_AUS_REVIEW_KEY;
  assert.equal(process.platform,'win32','Supply OPEN_AUS_REVIEW_KEY from a secret store');
  return run('powershell.exe','-NoProfile','-NonInteractive','-Command',
    '$k=Import-Clixml -LiteralPath (Join-Path $env:LOCALAPPDATA "OpenAUS/evidence-review-key.xml") -ErrorAction Stop; [Console]::Write([System.Net.NetworkCredential]::new("",$k).Password)');
}
async function get(path){
  const key=credential();
  assert.ok(key.length>=32,'Review key unavailable');
  const res=await fetch(library+path,{headers:{Authorization:'Bearer '+key},redirect:'error',signal:AbortSignal.timeout(30000)});
  assert.ok(res.ok,'Library returned '+res.status);
  if(!path.endsWith('/photo')) return res.json();
  assert.equal(res.headers.get('content-type'),'image/jpeg');
  return Buffer.from(await res.arrayBuffer());
}

export function eligible(row){
  return row.status==='Submitted' && row.kind==='Photo' && row.permission===permission.Photo;
}
export async function pending(read,seen){
  for(let offset=0;;offset+=25){
    const page=await read('?status=Submitted&offset='+offset);
    for(const item of page.items){
      if(item.kind!=='Photo'||seen(item.id)) continue;
      assert.match(item.id,/^[a-f0-9-]{36}$/);
      const row=await read('/'+item.id);
      if(row.id===item.id && eligible(row)) return row;
    }
    if(!page.more) return;
    assert.ok(page.items.length,'Invalid pagination');
  }
}
export function publicText(value,id){
  assert.ok(typeof value==='string' && value.trim().length>=5 && value.length<=400);
  assert.ok(!/[<>@\[\]\x00-\x1f]|https?:|www\.|[a-f0-9-]{36}/i.test(value) && !value.includes(id),'Keep contributor information and links out of public text');
  return value.trim();
}
export function checkPaths(files){
  assert.ok(files.length>0 && files.length<=5,'Expected one focused model change');
  for(const file of files) assert.match(file,/^airport\/inside\/(model|shops|interiors|baggage)\.js$/);
}
function keyFor(id){ return digest('aus-proposal/'+id).slice(0,20); }
function record(id){return join(home,keyFor(id)+'.json');}
const active=join(home,'active.json'), photo=join(home,'source.jpg');
const shotsFor=stage=>[stage,'angle-'+stage];
const stages=['before','after'].flatMap(shotsFor);
const ledger=id=>existsSync(record(id))?json(record(id)):null;
function contextFor(id){
  return readdirSync(home).filter(f=>/^[a-f0-9]{20}\.json$/.test(f) && f!==keyFor(id)+'.json')
    .flatMap(f=>json(join(home,f)).observations||[])
    .map(({feature,finding,confidence,basis,status})=>({feature,finding,confidence,basis,status}));
}
function scan(row,bytes,base){
  const prior=ledger(row.id);
  writeFileSync(photo,bytes,{mode:0o600});
  try{
    const known=[...contextFor(row.id).slice(-60),...(prior?.observations||[]).map(o=>({feature:o.feature,finding:o.finding}))];
    const readings=readPhoto(home,photo,row,known);
    const next=integrate(prior,readings,{model:process.env.OPEN_AUS_MODEL||'unknown',base,photoHash:digest(bytes)});
    save(record(row.id),next);
    return next;
  }finally{unlinkSync(photo);}
}
function finish(job,outcome){
  const event={...outcome,at:new Date().toISOString()};
  if(job.item) save(record(job.id),resolveFeature(ledger(job.id),job.item.feature,
    {report:job.report,base:job.base,...event}));
  else save(record(job.id),event);
  clearPrivate();
}
function clearPrivate(){
  for(const path of [photo,active,...stages.map(s=>join(home,s+'.jpg'))]){
    if(existsSync(path)) unlinkSync(path);
  }
}
function changed(){
  assert.equal(git('diff','--cached','--name-only'),'','Use an unstaged change');
  assert.equal(git('ls-files','--others','--exclude-standard'),'','Unexpected untracked files');
  const paths=git('diff','--name-only','--no-renames').split('\n').filter(Boolean);
  checkPaths(paths);
  git('diff','--check');
  for(const file of paths){
    assert.ok(lstatSync(file).isFile());
    assert.equal(git('ls-files','-s',file).slice(0,6),'100644');
    node('--check',file);
  }
  return paths;
}
function checkJob(job){
  assert.equal(git('rev-parse','HEAD'),job.base,'Base changed. Restart with cancel.');
  assert.equal(git('branch','--show-current'),job.branch,'Use the dedicated proposal branch');
}
function already(branch){
  return JSON.parse(gh('list','--state','all','--head',branch,'--json','url,headRepositoryOwner'))
    .find(p=>p.headRepositoryOwner.login.toLowerCase()==='ace319');
}
async function main([action,...args]){
  mkdirSync(home,{recursive:true,mode:0o700});
  const job=existsSync(active)?json(active):null;
  if(action==='revisit'){
    assert.ok(!job && !existsSync(join(home,'running')),'Finish the active job first');
    const [id]=args;
    assert.match(id,/^[a-f0-9-]{36}$/);
    const row=await get('/'+id);
    assert.ok(eligible(row));
    const result=scan(row,await get('/'+id+'/photo'),git('rev-parse','HEAD'));
    console.log('Recorded observations:',result.observations.length);
    return;
  }
  if(action==='adopt'){
    assert.ok(!job);
    const [id,number,sha]=args;
    assert.match(id,/^[a-f0-9-]{36}$/);
    assert.match(number,/^[1-9]\d*$/);
    assert.ok(!existsSync(record(id)) && eligible(await get('/'+id)));
    const pr=JSON.parse(gh('view',number,'--json','url,headRefOid,baseRefName'));
    assert.equal(pr.baseRefName,'main');
    assert.equal(pr.headRefOid,sha);
    save(record(id),{pr:pr.url,at:new Date().toISOString()});
    console.log(pr.url);
    return;
  }
  if(action==='run'){
    assert.ok(!job,'Resolve the interrupted review first');
    assert.ok(args.length===0 || (args.length===1 && args[0]==='--publish'));
    const lock=join(home,'running');
    writeFileSync(lock,String(process.pid),{flag:'wx'});
    try {
      await main(['next']);
      if(!existsSync(active)) return;
      const task=json(active);
      await reviewPhoto({task,home,photo,execute:main,patch:()=>git('diff','--no-ext-diff'),publish:args[0]==='--publish'});
    } finally { unlinkSync(lock); }
    return;
  }
  if(action==='check'||action==='next'){
    if(job){
      console.log('Resume the existing job. Private files:',active,photo);
      return;
    }
    const row=await pending(get,id=>done(ledger(id)));
    if(!row){ console.log('No pending photos.'); return; }
    const bytes=await get('/'+row.id+'/photo');
    assert.ok(bytes.length && bytes[0]===255 && bytes[1]===216);
    console.log('Eligible private JPEG, bytes:',bytes.length);
    if(action==='check') return;
    assert.match(git('remote','get-url','origin'),/^(https:\/\/github\.com\/|git@github\.com:)ace319\/open-aus(\.git)?$/i);
    assert.equal(git('status','--porcelain'),'','Use a clean dedicated checkout');
    git('fetch','origin','main');
    const base=git('rev-parse','origin/main');
    git('cat-file','-e',base+':tools/photo-queue.mjs');
    git('switch','--detach',base);
    const book=ledger(row.id)??scan(row,bytes,base);
    const item=pendingFeature(book);
    if(!item){console.log('No supported discrepancies.');return;}
    assert.equal(book.scans[item.scan].photoHash,digest(bytes),'Source changed. Revisit before proceeding.');
    const branch='photo/'+keyFor(row.id+'/'+item.feature);
    const linked=already(branch);
    if(linked){
      save(record(row.id),resolveFeature(book,item.feature,{pr:linked.url}));
      console.log('Already proposed',linked.url);return;
    }
    const related=contextFor(row.id).filter(o=>o.feature===item.feature);
    if(related.some(o=>o.status==='proposed')){
      save(record(row.id),resolveFeature(book,item.feature,{hold:'A related proposal exists. Compare before revisiting.'}));
      return;
    }
    if(git('branch','--list',branch)) {
      assert.equal(git('rev-parse',branch),base,'Existing work found. Inspect the local branch.');
      git('switch',branch);
    } else git('switch','-c',branch,base);
    const {id,area,subject,locator,claim,observed,camera}=row;
    save(active,{id,area,subject,locator,claim,observed,camera,branch,base,item,related});
    writeFileSync(photo,bytes,{mode:0o600});
    console.log('Private reference and untrusted context:',photo,active);return;
  }
  assert.ok(job,'Run next first');
  if(action==='cancel'){
    clearPrivate();
    console.log('Private files cleared. The local branch is untouched.');return;
  }
  if(action==='hold'){
    assert.ok(args[0]?.trim(),'Supply a private finding');
    checkJob(job);
    assert.equal(git('status','--porcelain'),'','Inspect edits before holding');
    finish(job,{hold:args[0],report:args[1]});return;
  }
  if(action==='link'){
    assert.match(args[0],/^[1-9]\d*$/);
    const pr=JSON.parse(gh('view',args[0],'--json','url,headRefOid,baseRefName'));
    assert.equal(pr.baseRefName,'main');
    assert.equal(pr.headRefOid,args[1],'Check the specific PR head first');
    finish(job,{pr:pr.url});console.log(pr.url);return;
  }
  checkJob(job);
  const dir='docs/reviews/'+keyFor(job.id+'/'+job.item.feature);
  if(action==='assessed'){
    assert.ok(typeof args[0]==='object');
    job.report=args[0];save(active,job);return;
  }
  if(action==='before'||action==='after'){
    const before=action==='before';
    if(before){
      assert.equal(git('status','--porcelain'),'');
      assert.equal(args.length,10);
      job.pose=args.map(Number);
      assert.ok(job.pose.every(Number.isFinite));
      delete job.patch;
      delete job.report;
    }else{
      assert.ok(job.before);changed();
    }
    node('worker/build.mjs');
    for(const [i,name] of shotsFor(action).entries()){
      const path=join(home,name+'.jpg');
      try{node('tools/render-observation.mjs',path,...job.pose.slice(i*5,i*5+5).map(String));}
      catch(error){if(error.status===42) return false; throw error;}
      job[name]=digest(readFileSync(path));
    }
    if(!before){
      delete job.report;
      job.patch=digest(git('diff','--no-ext-diff'));
    }
    save(active,job);console.log(home);return;
  }
  assert.equal(action,'publish','Expected check, next, before, after, publish, hold, link or cancel');
  const [title,change,limits]=args.map(v=>publicText(v,job.id));
  assert.equal(args.length,3);
  assert.ok(title.length<=100);
  const files=changed();
  const patch=git('diff','--no-ext-diff');
  assert.ok(patch.length<=32000,'Split large changes');
  assert.equal(digest(patch),job.patch,'Render after the last edit');
  assert.ok(!patch.includes(job.id) && !patch.includes('data:image/'));
  const source=readFileSync(photo);
  for(const field of [job.claim,job.locator]) {
    if(field?.trim().length>=20) {
      assert.ok(![patch,title,change,limits].some(text=>text.includes(field.trim())),'Remove quoted submission text');
    }
  }
  const report=job.report;
  assert.ok(report?.route && report.scores.length===2 && report.scores.every(s=>s.improved),'Independent assessment required');
  const shots=stages.map(name=>{
    const data=readFileSync(join(home,name+'.jpg'));
    assert.equal(digest(data),job[name]);
    assert.ok(!data.equals(source));
    return [name,data];
  });
  assert.ok(eligible(await get('/'+job.id)),'Photo no longer pending');
  assert.ok(!already(job.branch),'Already proposed');
  git('fetch','origin','main');
  assert.equal(git('rev-parse','origin/main'),job.base,'Main changed. Recompare first.');
  // The terminal suite loads model code. Do not grant it network, child
  // process or write privileges, or pass the parent process credentials.
  execFileSync(process.execPath,['--permission','--allow-fs-read=.','worker/inside.test.mjs'],{
    stdio:'inherit',env:{SystemRoot:process.env.SystemRoot||''},timeout:120000
  });
  mkdirSync(dir,{recursive:true});
  for(const [name,data] of shots) writeFileSync(dir+'/'+name+'.jpg',data,{flag:'wx'});
  git('add','--',...files,...stages.map(name=>dir+'/'+name+'.jpg'));
  git('commit','-m',title);
  const sha=git('rev-parse','HEAD');
  const root='https://raw.githubusercontent.com/'+repo+'/'+sha+'/'+dir+'/';
  const body=[change,'**Evidence and limits** — '+limits,
    '| Before | Proposed |\n| --- | --- |\n| ![Before]('+root+'before.jpg) | ![Proposed]('+root+'after.jpg) |\n'+
    '| ![Alternate before]('+root+'angle-before.jpg) | ![Alternate proposed]('+root+'angle-after.jpg) |',
    'Baseline **'+report.baseline+'**. Gain **'+report.route.gain+'**. Recommendation **'+report.route.route+'**. '+report.route.reasons.join('. '),
    'Color and edge distances (lower is closer): '+report.scores.map(s=>s.previous+' → '+s.current).join(', ')+'. Landmark RMS: '+(report.error??'unverified')+'. Attempt '+report.attempt+'.',
    'Production build, terminal tests and paired renders passed. Cameras `'+job.pose.join(' ')+'`. Original photo held privately.',
    'Review here. Merge, request changes, close, or delegate a refinement to your coding assistant.'].join('\n\n');
  git('push','https://github.com/'+repo+'.git','HEAD:refs/heads/'+job.branch);
  const url=gh('create','--head',job.branch,'--base','main','--title',title,'--body',body);
  finish(job,{pr:url}); console.log(url);
}
if(process.argv[1] && import.meta.url===pathToFileURL(resolve(process.argv[1])).href){
  main(process.argv.slice(2)).catch(error=>{
    console.error(error.message.split('\n')[0]);
    process.exitCode=1;
  });
}

// One local audit. Run browser workloads sequentially so they don't distort
// one another's timings. Failures in one branch don't suppress other branches.
import {spawn} from 'node:child_process';
import {mkdir,writeFile,readFile} from 'node:fs/promises';
import {existsSync} from 'node:fs';
import {resolve,relative,sep} from 'node:path';
import {server} from './visitor-server.mjs';

if(process.argv.includes('--explore')){
  const {explore}=await import('./visitor-explore.mjs');
  await explore(server);
  process.exit(process.exitCode??0);
}

const out=resolve('airport/shots/visitor','audit-'+new Date().toISOString().replace(/[:.]/g,'-'));
await mkdir(out,{recursive:true});
const cycle=Number(process.argv.find(s=>s.startsWith('--cycle='))?.split('=')[1]||0);
if(!Number.isSafeInteger(cycle)||cycle<0) throw Error('Use a nonnegative integer cycle');
const full=process.argv.includes('--full');
const runs=[],issues=new Map();
const chrome='C:/Program Files/Google/Chrome/Application/chrome.exe';
if(!process.env.CHROME_PATH&&existsSync(chrome)) process.env.CHROME_PATH=chrome;
const escape=v=>String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;');
const link=file=>relative(out,file).split(sep).join('/');
function flag(family,level,run,detail){
  if(!issues.has(family)) issues.set(family,{family,level,examples:[]});
  const issue=issues.get(family);
  issue.level=Math.min(level,issue.level);
  issue.examples.push({run,detail});
}
async function report(complete=false){
  const findings=[...issues.values()].sort((a,b)=>a.level-b.level||b.examples.length-a.examples.length);
  await writeFile(resolve(out,'summary.json'),JSON.stringify({cycle,complete,full,runs,findings},null,2));
  const cards=findings.map(f=>`<details open><summary>P${f.level} · ${escape(f.family)} · ${f.examples.length} observations</summary>
   ${f.examples.map(x=>'<p>'+escape(x.run)+' · '+escape(x.detail)+'</p>').join('')}</details>`).join('');
  const list=runs.map(r=>`<li><a href="${r.log}">${escape(r.name)}</a> · ${r.ok?'completed':'incomplete'} ${r.count??''} ${r.evidence?'<a href="'+r.evidence+'">evidence</a>':''}</li>`).join('');
  await writeFile(resolve(out,'index.html'),`<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Open AUS inspection</title>
  <style>body{max-width:860px;margin:4% auto;padding:16px;color:#183244;font:16px/1.55 system-ui}a{color:#006262}details{background:#f2f5f6;padding:1em;margin:10px 0}summary{cursor:pointer;font-weight:bold}li{padding:5px}</style><b>OPEN AUS / VISITOR · CYCLE ${cycle}</b><h1>${complete?'Inspection complete':'Inspection in progress'}</h1>
  <p>${runs.length} runs · ${findings.length} issue families. Repeated observations count toward scope. A completed run may contain findings.</p>
  <p>P1 blocks a task or loses the subject. P2 affects visibility, navigation or repeatable timing. P3 needs confirmation.</p>
  ${cards}<h2>Inspection log</h2><ul>${list}</ul><a href="summary.json">Machine-readable results</a>`);
}
async function run(name,script,args=[]){
  console.log('Inspecting',name);
  const child=spawn(process.execPath,['tools/'+script+'.mjs',...args],{windowsHide:true,timeout:300000});
  let text='';
  for(const stream of [child.stdout,child.stderr]) stream.on('data',s=>{text+=s;});
  const code=await new Promise(resolve=>{child.on('error',e=>{text+=String(e);});child.on('close',resolve);});
  const r={name,ok:code===0,log:name+'.txt'};
  runs.push(r);
  await writeFile(resolve(out,r.log),text);
  const folder=text.match(/^Visitor evidence (.+)$/m)?.[1].trim();
  if(!r.ok) flag('Incomplete check '+script,1,name,'Inspect log for test or viewer error');
  if(r.ok && script==='visit-terminal' && !folder) throw Error('Missing evidence for '+name);
  if(folder&&r.ok){
    const flight=args.includes('--flights');
    const file=flight?'flights.json':'audit.json';
    const data=JSON.parse(await readFile(resolve(folder,file),'utf8'));
    r.evidence=link(resolve(folder,'index.html'));
    r.count=data.rows.length;
    if(!r.count) throw Error('Empty evidence for '+name);
    r.flags=0;
    for(const row of data.rows){
      const reasons=flight?row.issues:row.reasons;
      if(reasons.length) r.flags++;
      for(const reason of reasons){
        const key=flight?reason.replace(/^.+% hidden by .+$/,'Aircraft hidden').replace(/^Camera moved .+$/,'Camera jump'):reason;
        flag(key,row.priority||(/Lost selection|outside view/.test(key)?1:2),name,flight?row.phase+' · '+row.shot:row.key);
      }
    }
    if(!flight) r.gates=data.rows.filter(x=>x.key.startsWith('bridge/')&&x.metrics&&x.metrics.occupied).map(x=>x.key.split('/')[1]);
  }
  r.gaps=[...text.matchAll(/largest gap ([\d.]+) ms/g)].map(m=>Number(m[1]));
  await report();
  return r;
}
await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
const origin='http://127.0.0.1:'+server.address().port;
console.log(out);
try{
  await run('search','visitor-search',[origin]);
  if(full) await run('search-views','check-search-views',[origin]);
  const survey=await run('survey','visit-terminal',['--audit']);
  const timing=await run('opening','check-arrival',[origin]);
  if(timing.ok && timing.gaps.length!==2) flag('Missing opening timings',1,'opening','Expected home and direct entry');
  if(timing.gaps.some(g=>g>=100)){
    const repeat=await run('opening-repeat','check-arrival',[origin,'--motion']);
    const level=repeat.gaps.some(g=>g>=100)?2:3;
    for(const r of [timing,repeat]) if(r.gaps.length) flag('Opening frame gaps',level,r.name,r.gaps.join(' / ')+' ms (home / direct)');
  }
  for(const check of ['preload','cabin','turnaround','ground-view']){
    const test=await run(check,'check-'+check,[origin]);
    if(!test.ok) await run(check+'-repeat','check-'+check,[origin]);
  }
  const gates=survey.gates?.sort((a,b)=>a-b)||[];
  const controls=['16','2','34','3'];
  const rotating=gates.filter(g=>!controls.includes(g));
  if(rotating.length<2) flag('Insufficient exploratory routes',1,'survey','Need two additional occupied gates for independent cycles');
  const next=rotating[cycle%rotating.length];
  const targets=new Set(full?['16',...gates]:[...controls,next].filter(Boolean));
  for(const gate of targets){
    const args=['--flights',...(gate==='16'?[]:['--gate='+gate])];
    const r=await run('gate-'+gate,'visit-terminal',args);
    if(r.flags||!r.ok){
      const repeat=await run('gate-'+gate+'-repeat','visit-terminal',args);
      if(repeat.flags){
        const neighbors=gates.filter(g=>+g!==+gate).sort((a,b)=>Math.abs(a-gate)-Math.abs(b-gate));
        for(const n of neighbors.slice(0,2)) targets.add(n);
      }
    }
  }
  await report(true);
  if([...issues.values()].some(f=>f.level<=2)) process.exitCode=1;
}finally{server.close();}

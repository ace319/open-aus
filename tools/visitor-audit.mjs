// Discover issues in independent visitor journeys. Reproduce individual
// failures, then test nearby cases for the extent of the same defect.
import {writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

function search(){
  const {ui}=__debug;
  const input=document.querySelector('.ui-search input');
  input.focus();
  const results=[];
  function check(kind,query,expected,field){
    input.value=query;
    input.dispatchEvent(new Event('input',{bubbles:true}));
    const values=[...document.querySelectorAll('.ui-row')].map(b=>field?b.querySelector(field)?.textContent:b.innerText);
    const matches=values.findIndex(v=>kind==='destination'?v===expected:
      kind==='gate'?v?.split('\n').includes(expected):v?.includes(expected));
    results.push({kind,query,expected,rank:matches+1,first:values[0]});
  }
  for(const site of AUS.field.gates) for(const prefix of ['Gate ','Gate 0'])
    check('gate',prefix+site.ref,'Gate '+site.ref);
  for(const p of ui.places) check('destination',p.name,p.name,'b');
  for(const it of ui.items) if(it.flight?.ident)
    check('flight',it.flight.ident,it.flight.ident,'b');
  input.value='';
  input.blur();
  return results;
}
const devices=[[1280,720],[390,844],[844,390],[320,568],[641,600],[768,1024]];
const variants=[[360,740],[640,480],[667,375],[720,540],[1024,600]];
export async function audit({page,out,errors,installProbe,visit,doorClearance}){
  console.log(out);
  const data=await page.evaluate(installProbe);
  const gates=data.occupied.map(id=>id.slice(5)).sort((a,b)=>a-b);
  const rows=[];
  const save=()=>writeFile(resolve(out,'audit.json'),JSON.stringify({rows,errors},null,2));
  function record(key,priority,reasons,metrics){
    const row={key,priority:reasons.length?priority:0,reasons,metrics};
    rows.push(row);
    if(row.priority) console.log(priority,key,reasons.join(' '));
    return row;
  }
  for(const layer of ['ground','terminal','bridges','markings','vehicles'])
    record('layer/'+layer,1,data.pieces[layer]==='ok'?[]:['Layer unavailable'],data.pieces[layer]);
  for(const {ref} of data.field){
    const plan=data.plans.find(p=>p.ref===ref),reasons=[];
    if(!plan?.door){
      if(ref!=='13') reasons.push('Missing jet bridge or portal');
    }else{
      reasons.push(...plan.warnings);
      const d=plan.door;
      if((d.p[0]-plan.R[0])*d.out[0]+(d.p[1]-plan.R[1])*d.out[1]>1.45) reasons.push('Embedded pivot');
      if(doorClearance(plan)>0.5) reasons.push('Offset portal');
      if(plan.docked!==gates.includes(ref)) reasons.push('Occupancy mismatch');
    }
    record('bridge/'+ref,2,reasons,{pivot:plan?.R,occupied:gates.includes(ref)});
  }
  const lookups=await page.evaluate(search);
  for(const l of lookups) record('search/'+l.kind+'/'+l.query,2,!l.rank?['Missing result']:l.rank>1?['Exact name not first']:[],l);
  if(lookups.some(l=>!l.rank)) await page.evaluate(search).then(again=>{
    for(const l of again) if(!l.rank) record('repeat/'+l.kind+'/'+l.query,2,['Missing result'],l);
  });
  await save();
  const sample=gates.filter((_,i)=>i%4===0||i===gates.length-1);
  const resize=async([width,height])=>{
    await page.setViewport({width,height});
    await page.evaluate(async()=>{
      for(let n=0;n<6;n++) await new Promise(requestAnimationFrame);
    });
  };
  async function transition(from,to,gate,mode,stage){
    await resize(from);
    const plan={ref:gate};
    const initial=await page.evaluate(visit,{plan,mode});
    await resize(to);
    const m=await page.evaluate(visit,{plan,mode,retained:true});
    const reasons=[];
    if(!m.samples) reasons.push('Aircraft missing');
    if(m.marginPx<0) reasons.push('Aircraft clipped after resize');
    if(m.blocked>=10) reasons.push('Obstruction');
    const key=[stage,from.join('x'),to.join('x'),mode,gate].join('/');
    const row=record(key,m.marginPx< -40||!m.samples?1:2,reasons,{...m,initialMargin:initial.marginPx});
    if(reasons.length || (stage==='resize' && mode==='overview')){
      if(!rows.some(r=>r.shot&&r.key.startsWith(stage+'/'+from.join('x')+'/'+to.join('x')+'/'+mode+'/'))){
        row.shot=key.replaceAll('/','-')+'.jpg';
        await page.screenshot({path:resolve(out,row.shot),quality:84});
      }
    }
    if(mode==='ramp') await page.evaluate(()=>document.querySelector('[data-act="ramp"]').click());
    return reasons.length;
  }
  const directions=[[0,1],[1,2],[2,1],[0,4],[1,3],[5,0]];
  const expand=[];
  for(const [a,b] of directions) for(const mode of ['overview','ramp']){
    const problem=await transition(devices[a],devices[b],gates[0],mode,'resize');
    // Permanent regression cases from the first resize investigation.
    if(problem || (mode==='overview' && (b===1||b===4))) expand.push([a,b,mode]);
  }
  await save();
  for(const [a,b,mode] of expand){
    await transition(devices[a],devices[b],gates[0],mode,'confirm');
    for(const gate of sample.slice(1)) await transition(devices[a],devices[b],gate,mode,'scope');
    await save();
  }
  const failed=new Set();
  const tested=new Set();
  async function explore(size,stands,stage){
    const [width,height]=size;
    await page.setViewport({width,height});
    await page.evaluate(async()=>{for(let n=0;n<4;n++) await new Promise(requestAnimationFrame);});
    for(const gate of stands) for(const mode of ['overview','ramp']){
      const key=size.join('x')+'/'+mode+'/'+gate;
      if(tested.has(key)&&stage!=='repeat') continue;
      tested.add(key);
      const m=await page.evaluate(visit,{plan:{ref:gate},mode});
      const reasons=[];
      if(!m.samples) reasons.push('Aircraft missing');
      if(m.marginPx<0) reasons.push('Aircraft clipped');
      if(m.blocked>=10) reasons.push('Obstruction');
      if(mode==='ramp'&&Math.abs(m.pose.pos[1]-0.6)>0.02) reasons.push('Ramp height');
      const card=await page.evaluate(()=>{
        const el=document.querySelector('.ui-card');
        const b=el.getBoundingClientRect();
        const close=el.querySelector('.x').getBoundingClientRect();
        const x=close.left+close.width/2,y=close.top+close.height/2;
        return {overflow:el.scrollWidth-el.clientWidth,close:!!document.elementFromPoint(x,y)?.closest('.ui-card .x'),height:b.height};
      });
      if(!card.close) reasons.push('Close inaccessible');
      if(card.overflow>2) reasons.push('Card overflow');
      const row=record(stage+'/'+key,!m.samples||!card.close?1:2,reasons,{...m,card});
      if(reasons.length){
        failed.add(gate);
        row.shot=stage+'-'+key.replaceAll('/','-')+'.jpg';
        await page.screenshot({path:resolve(out,row.shot),quality:84});
      }
      if(mode==='ramp') await page.evaluate(()=>document.querySelector('[data-act="ramp"]').click());
    }
    await save();
  }
  for(const size of devices) await explore(size,sample,'survey');
  const affected=devices.filter(s=>rows.some(r=>r.priority&&r.key.startsWith('survey/'+s.join('x')+'/')));
  for(const size of affected){
    await explore(size,[...failed],'repeat');
    await explore(size,gates,'extent');
  }
  for(const size of variants) if(failed.size) await explore(size,[...failed],'boundary');
  await save();
  const cards=rows.filter(r=>r.priority||r.shot).map(r=>`<article><b>${r.key}</b><p>${r.reasons.join(', ')||'Within checks'}</p>${r.shot?'<a href="'+r.shot+'"><img alt="Inspection" src="'+r.shot+'"></a>':''}</article>`);
  await writeFile(resolve(out,'index.html'),`<!doctype html><meta charset="utf-8"><title>Open AUS survey</title><style>body{margin:4%;font:16px system-ui;color:#163246}main{display:grid;grid-template-columns:repeat(auto-fit,minmax(300px,1fr));gap:18px}img{width:100%}article{overflow-wrap:anywhere}</style><h1>Explore survey</h1><p>${rows.length} cases · ${rows.filter(r=>r.priority).length} flags · <a href="audit.json">All observations</a></p><main>${cards.join('')}</main>`);
  console.log(rows.length,'cases',rows.filter(r=>r.priority).length,'flags',errors);
}

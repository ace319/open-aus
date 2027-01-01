import {areas,subjects,steps} from './catalog.js';

const $=id=>document.getElementById(id);
const filters=$('filters').elements, decision=$('decision').elements;
for (const [select,values] of [[decision.area,areas],[decision.subject,subjects],[filters.area,areas],[filters.subject,subjects],[filters.status,Object.keys(steps)]]) {
  for (const value of values) select.add(new Option(value,value));
}
filters.status.value='Submitted';
let key='', offset=0, selected, query=0, lookup=0;
async function api(path,body) {
  const res=await fetch('/api/evidence/library'+path,{headers:{Authorization:'Bearer '+key,
    'X-Desk':document.querySelector('meta[name=desk]').content},
    ...(body?{method:'POST',body:JSON.stringify(body)}:{})});
  if (!res.ok) throw Error((await res.json()).error);
  return path.endsWith('/photo') ? res.blob() : res.json();
}
function add(parent,tag,value) {
  const node=document.createElement(tag);
  node.textContent=value;
  parent.append(node);
  return node;
}
function fail(error) {
  $('error').textContent=error.message;
  $('error').scrollIntoView();
}
function clearDetail() {
  lookup++;
  selected=null;
  URL.revokeObjectURL($('photo').src);
  $('photo').hidden=true;
  $('photo').removeAttribute('src');
  $('detail').hidden=true;
}
async function list(start=0) {
  const n=++query;
  $('error').textContent='';
  const params=new URLSearchParams(new FormData($('filters')));
  params.set('offset',start);
  const data=await api('?'+params);
  if (query!==n) return;
  offset=start;
  $('identity').textContent='Reviewing as '+data.reviewer;
  $('auth').hidden=true;
  $('desk').hidden=$('lock').hidden=false;
  $('previous').hidden=!offset;
  $('next').hidden=!data.more;
  const results=$('list');
  results.replaceChildren();
  if (!data.items.length) add(results,'p','No matching observations.');
  for (const item of data.items) {
    const button=add(results,'button',item.area+' · '+item.subject);
    button.className='result';
    add(button,'span',item.status+' · '+item.created.slice(0,10)+' · '+item.kind);
    if (item.claim) add(button,'span',item.claim);
    button.onclick=()=>{
      results.querySelector('[aria-current]')?.removeAttribute('aria-current');
      button.setAttribute('aria-current','true');
      inspect(item.id).catch(fail);
    };
  }
}
async function inspect(id) {
  clearDetail();
  const n=lookup;
  const row=await api('/'+id);
  if (n!==lookup) return;
  selected=row;
  decision.area.value=row.area;
  decision.subject.value=row.subject;
  $('heading').textContent=row.area+' · '+row.subject;
  $('reference').textContent=row.id;
  $('permalink').href='#'+row.id;
  $('metadata').replaceChildren();
  for (const [name,value] of [
    ['Comment',row.claim],['Original context',[row.original_area,row.original_subject].filter(v=>v!=='Unassigned').join(' · ')],['Date seen',row.observed||'Unknown'],['View',row.locator],
    ['Source',row.source||row.kind],['Uncertainty',row.limits||'Unspecified'],['Contributor edits',row.edits],
    ['Credit',row.credit||'Anonymous'],['Model camera (eye, target)',row.camera],
    ['Permission at submission',row.permission]
  ]) if (value) {
    add($('metadata'),'dt',name);
    add($('metadata'),'dd',value);
  }
  $('history').replaceChildren();
  for (const event of row.history) {
    const entry=add($('history'),'article','');
    add(entry,'b',event.status);
    add(entry,'small',[event.checked,event.reviewer].filter(Boolean).join(' · '));
    if (event.area) add(entry,'small',event.area+' · '+event.subject);
    add(entry,'p',event.note);
    if (event.link) {
      const link=add(entry,'a','View model change ↗');
      link.href=event.link;
      link.target='_blank';
      link.rel='noopener noreferrer';
    }
  }
  $('decision').hidden=!steps[row.status].length || row.kind==='Photo';
  $('issue').textContent='';
  decision.status.replaceChildren(new Option('Choose a stage',''),...steps[row.status].map(s=>new Option(s,s)));
  decision.note.value=decision.link.value='';
  decision.link.required=false;
  $('detail').hidden=false;
  $('detail').scrollIntoView({block:'start'});
  if (row.kind==='Photo' && row.status!=='Rejected') {
    try {
      const photo=await api('/'+id+'/photo');
      if (lookup!==n) return;
      $('photo').src=URL.createObjectURL(photo);
      await $('photo').decode();
      if (lookup!==n) return;
      $('photo').hidden=false;
    } catch {
      if (lookup!==n) return;
      $('issue').textContent='Photo unavailable. Reload before reviewing or reject the record.';
      decision.status.replaceChildren(new Option('Choose a stage',''),new Option('Rejected','Rejected'));
    }
    $('decision').hidden=false;
  }
}
$('auth').onsubmit=e=>{
  e.preventDefault();
  key=$('key').value;
  $('key').value='';
  const id=location.hash.slice(1);
  if (/^[a-f0-9-]{36}$/.test(id)) {
    filters.q.value=id;
    filters.status.value='';
    list().then(()=>inspect(id)).catch(fail);
  } else list().catch(fail);
};
$('lock').onclick=()=>location.reload();
window.addEventListener('pagehide',()=>{
  key='';
  clearDetail();
  $('list').replaceChildren();
  $('desk').hidden=true;
});
window.addEventListener('pageshow',e=>{ if (e.persisted) location.reload(); });
function search(start) {
  clearDetail();
  list(start).catch(fail);
}
$('previous').onclick=()=>search(offset-25);
$('next').onclick=()=>search(offset+25);
$('filters').onsubmit=e=>{ e.preventDefault(); search(0); };
$('filters').onreset=()=>queueMicrotask(()=>search(0));
$('batch').onclick=()=>{
  filters.q.value=selected.batch;
  filters.area.value=filters.subject.value=filters.status.value='';
  search(0);
  $('filters').scrollIntoView();
};
$('related').onclick=()=>{
  filters.q.value=filters.status.value='';
  filters.area.value=selected.area;
  filters.subject.value=selected.subject;
  search(0);
  $('filters').scrollIntoView();
};
decision.status.onchange=()=>{ decision.link.required=['Modeled','Verified'].includes(decision.status.value); };
$('decision').onsubmit=async e=>{
  e.preventDefault();
  const row=selected;
  const action=Object.fromEntries(new FormData($('decision')));
  if (action.status==='Rejected' && !confirm('Reject this record and permanently remove any photo? The written history remains.')) return;
  $('decision').inert=true;
  try {
    await api('/'+row.id,{...action,revision:row.revision});
    if (selected===row) await Promise.all([list(offset),inspect(row.id)]);
  } catch (error) { $('issue').textContent=error.message; }
  finally { $('decision').inert=false; }
};

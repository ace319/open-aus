import {areas,subjects,permission,maxBytes,maxPhotos,batchBytes} from './catalog.js';
import {captureDate} from './date.js';

const $=id=>document.getElementById(id);
const form=$('submission'), f=form.elements;
const embedded=document.body.classList.contains('embedded');
function report(state) {
  if (!embedded) return;
  const origin=document.referrer?new URL(document.referrer).origin:location.origin;
  if (origin===location.origin) {
    parent.postMessage({type:'aus-photo',height:document.querySelector('main').offsetHeight,state},origin);
  }
}
if (embedded) {
  new ResizeObserver(()=>report()).observe(document.querySelector('main'));
  addEventListener('keydown',e=>{
    if (e.key==='Escape') { e.preventDefault(); report('close'); }
  });
  $('progress').textContent='Sending… You can close this panel and keep exploring.';
}
const params=new URLSearchParams(location.hash.slice(1));
const view=params.get('view')?.split(',').map(Number);
let context={};
function setContext(area,subject,camera,locator) {
  context={area:areas.includes(area)?area:'',subject:subjects.includes(subject)?subject:'',camera,locator};
  const label=[locator||context.area,context.subject,camera?'3D view':''].filter(Boolean).join(' · ');
  $('context').hidden=!label;
  $('context').textContent=label+' ×';
  $('context').setAttribute('aria-label','Remove '+label);
}
setContext(params.get('area'),params.get('subject'),view?.length===6 && view.every(Number.isFinite)?view:null,params.get('locator')?.slice(0,120));
$('context').onclick=()=>setContext();
function choose(area,subject) {
  setContext(area,subject);
  $('ideas').open=false;
  $('title').scrollIntoView({block:'center'});
}
for (const [area,subject,label] of [
  ['Gate 18','Jet bridge','Gate 18 · bridge and windows'],
  ['Gate 13','Interior details','Gate 13 · stairs and escalators'],
  ['Departures','Airport branding','Departures · signs and logos'],
  ['Terminal exterior','Lighting','Terminal · evening lights'],
  ['','Ground equipment','Ramp · cart and truck markings']
]) {
  const button=document.createElement('button');
  button.textContent=label;
  button.onclick=()=>choose(area,subject);
  $('requests').append(button);
}

// A schematic, with leaders for closely spaced gate labels.
const map=$('gates');
function svg(tag,attrs,parent=map) {
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for (const [key,value] of Object.entries(attrs)) el.setAttribute(key,value);
  parent.append(el);
  return el;
}
map.closest('details').ontoggle=async e=>{
  if (!e.target.open || map.childElementCount) return;
  const response=await fetch('gates.json');
  if (!response.ok) return;
  const data=await response.json();
  map.setAttribute('viewBox','0 0 1800 430');
  const used=[];
  for (const {ref,p} of data.sort((a,b)=>a.ref-b.ref)) {
    const x=900+p[0]*.95, y=115+p[1]*1.15;
    let cy=y;
    while (used.some(([a,b])=>Math.hypot(x-a,cy-b)<24)) cy+=y<85?-24:24;
    used.push([x,cy]);
    const pos=2*cy+20;
    if (cy!==y) svg('line',{x1:x*2,y1:y*2+20,x2:x*2,y2:pos,stroke:'#076661'});
    const label='Gate '+ref;
    const group=svg('g',{role:'button',tabindex:0,'aria-label':label,transform:'translate('+x*2+' '+pos+')'});
    svg('circle',{r:22},group);
    svg('text',{'text-anchor':'middle',y:5},group).textContent=ref;
    group.onclick=()=>choose(label,'');
    group.onkeydown=event=>{
      if (['Enter',' '].includes(event.key)) { event.preventDefault(); group.onclick(); }
    };
  }
};


let photo=params.get('kind')!=='Correction', token='', widget, busy=false;
let generation=0, prepared=Promise.resolve([]), count=0;
function ready() {
  $('send').disabled=busy || !token || (photo ? !count : !f.claim.value.trim());
}
function mode() {
  $('invite').hidden=!photo;
  $('title').textContent=photo?'Help build Open AUS':'Report a correction';
  $('photoBox').hidden=!photo;
  $('file').required=photo;
  $('linkBox').hidden=photo;
  f.source.disabled=photo;
  f.claim.required=!photo;
  f.claim.placeholder=photo?'Add a comment (optional)':'What should we correct?';
  $('terms').textContent=permission[photo?'Photo':'Correction'];
  $('send').textContent=photo?'Submit photos':'Submit correction';
  $('mode').textContent=photo?'Report a correction':'Share photos instead';
  ready();
}
mode();
$('mode').onclick=()=>{ photo=!photo; mode(); };
f.claim.oninput=ready;

async function compress(file,limit) {
  if (file.size>20*1024*1024 || !['image/jpeg','image/webp','image/png'].includes(file.type)) throw Error();
  const observed=file.type==='image/jpeg'?captureDate(await file.slice(0,262144).arrayBuffer()):'';
  const bitmap=await createImageBitmap(file,{imageOrientation:'from-image'});
  try {
    const canvas=document.createElement('canvas');
    const ctx=canvas.getContext('2d',{alpha:false});
    for (const [side,quality] of [[2200,.88],[1800,.78],[1400,.72],[1000,.65]]) {
      const scale=Math.min(1,side/Math.max(bitmap.width,bitmap.height));
      canvas.width=Math.max(1,Math.round(bitmap.width*scale));
      canvas.height=Math.max(1,Math.round(bitmap.height*scale));
      ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);
      const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
      if (blob && blob.size<=limit) return {blob,observed};
    }
    throw Error();
  } finally { bitmap.close(); }
}
function clearPreview() {
  for (const img of $('preview').children) URL.revokeObjectURL(img.src);
  $('preview').replaceChildren();
}
const hint=$('size').textContent;
$('file').onchange=()=>{
  const current=++generation;
  const files=Array.from($('file').files);
  clearPreview();
  $('error').textContent='';
  count=files.length<=maxPhotos?files.length:0;
  $('size').textContent=count?count+' selected':hint;
  if (count) $('preview').textContent='Preparing previews…';
  $('pick').textContent=count?'Change selection':'Choose photos';
  ready();
  if (!count) {
    if (files.length) $('error').textContent='Please choose up to 15 photos at once.';
    return;
  }
  // Decode one at a time to avoid holding a whole camera roll in memory.
  prepared=(async()=>{
    const images=[];
    for (const file of files) {
      const item=await compress(file,Math.min(maxBytes,Math.floor(batchBytes/files.length)));
      if (current!==generation) return [];
      images.push(item);
      const img=new Image();
      img.alt='Photo '+images.length;
      img.src=URL.createObjectURL(item.blob);
      if (images.length===1) $('preview').replaceChildren();
      $('preview').append(img);
    }
    return images;
  })().catch(()=>{
    if (current===generation) {
      count=0;
      clearPreview();
      $('size').textContent='Choose readable JPEG, WebP or PNG files up to 20 MB each.';
      ready();
    }
    return [];
  });
};
form.onsubmit=async event=>{
  event.preventDefault();
  if ($('send').disabled) return;
  const kind=photo?'Photo':'Correction';
  const data={...context,kind,permission:$('terms').textContent,claim:f.claim.value,
    source:photo?'':f.source.value};
  busy=true;
  $('invite').hidden=true;
  ready();
  form.hidden=true;
  $('ideas').hidden=true;
  $('progress').hidden=false;
  $('error').textContent='';
  report('sending');
  try {
    const images=photo?await prepared:[];
    if (photo && !images.length) throw Error('No photos sent. Please check your selection.');
    data.dates=images.map(item=>item.observed);
    const body=new FormData();
    body.set('record',JSON.stringify(data));
    body.set('token',token);
    for (const {blob} of images) body.append('photo',blob,'reference.jpg');
    const res=await fetch('/api/evidence',{method:'POST',body});
    const result=await res.json();
    if (!res.ok) throw Error(result.error);
    $('title').textContent=(photo?(images.length===1?'Photo received':images.length+' photos received'):'Correction received')+' ✓';
    form.reset();
    clearPreview();
    prepared=Promise.resolve([]);
    $('receipt').hidden=false;
    // A standalone page has no enclosing dialog to close.
    if (!embedded) setTimeout(()=>{
      $('receipt').hidden=true;
      $('ideas').hidden=false;
      form.hidden=false;
      busy=false;
      token='';
      $('file').onchange();
      mode();
      window.turnstile.reset(widget);
    },2000);
  } catch (error) {
    form.hidden=false;
    $('invite').hidden=!photo;
    $('ideas').hidden=false;
    $('error').textContent=error.message || 'Could not submit. Please try again.';
    busy=false;
    token='';
    ready();
    window.turnstile.reset(widget);
  } finally {
    // Measure only the final panel, without the outgoing progress message.
    $('progress').hidden=true;
    report($('receipt').hidden?'error':'sent');
  }
};

async function start() {
  const {siteKey}=await (await fetch('/api/evidence/config')).json();
  if (!siteKey) throw Error();
  const script=document.createElement('script');
  script.src='https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
  await new Promise((resolve,reject)=>{
    script.onload=resolve;
    script.onerror=reject;
    document.head.append(script);
  });
  form.hidden=false;
  widget=window.turnstile.render('#challenge',{sitekey:siteKey,action:'evidence',size:'flexible',appearance:'interaction-only',
    callback:value=>{ token=value; ready(); },
    'expired-callback':()=>{ token=''; ready(); },
    'error-callback':()=>{ token=''; ready(); $('error').textContent='Spam check failed. Reload to try again.'; }
  });
  $('availability').hidden=true;
}
start().catch(()=>{
  form.hidden=true;
  $('availability').textContent='Submissions are paused. Please keep your photo and check back later.';
});

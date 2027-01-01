import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,mkdirSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {permission} from '../evidence/catalog.js';
import {eligible,pending,checkPaths,publicText} from '../tools/photo-queue.mjs';
import {prepareEdits,reviewPhoto} from '../tools/photo-agent.mjs';

const row={id:'a'.repeat(36),kind:'Photo',status:'Submitted',permission:permission.Photo};
test('queue skips previous cases, corrections and stale records across pages',async()=>{
  assert.ok(!eligible({...row,permission:''}));
  assert.ok(!eligible({...row,status:'Rejected'}));
  const seen='b'.repeat(36);
  const read=async path=>{
    if(path.endsWith('offset=0')) return {items:[{...row,id:seen},{kind:'Correction'}],more:true};
    if(path.endsWith('offset=25')) return {items:[row]};
    assert.equal(path,'/'+row.id);
    return row;
  };
  assert.equal(await pending(read,id=>id===seen),row);
  assert.equal(await pending(async()=>({items:[row]}),()=>true),undefined);
});
test('only bounded local drawing changes and public prose are candidates',()=>{
  const file='airport/inside/model.js',original="color('#171619');",replacement="color('#212124');";
  const edit={file,original,replacement};
  checkPaths([file]);
  assert.equal(prepareEdits([edit],()=>original).get(file).modified,replacement);
  assert.throws(()=>prepareEdits([edit],()=>original+original));
  assert.throws(()=>prepareEdits([{...edit,replacement:'fetch(url)'}],()=>original));
  for(const path of ['worker/index.mjs','airport/inside/../model.js','airport/inside/walk.js','source.jpg']){
    assert.throws(()=>checkPaths([path]));
    assert.throws(()=>prepareEdits([{...edit,file:path}],()=>original));
  }
  for(const value of [row.id,'private@example.org','https://example.org','![link](x)'])
    assert.throws(()=>publicText(value,row.id));
});
import {integrate,done,pendingFeature,resolveFeature,triage,alignment} from '../tools/photo-observations.mjs';
import {compare,validateBox} from '../tools/observation-score.mjs';
import sharp from 'sharp';

const box=[.1,.1,.9,.9];
const item={feature:'shop-fascia',candidate:true,box,finding:'Pale background',
  confidence:'high',basis:'visible',limits:'Color is approximate'};
const scan={model:'fixture',base:'abc',photoHash:'123'};
const landmarks=[{name:'post',photo:[.1,.5],render:[.1,.5]},{name:'beam',photo:[.7,.2],render:[.7,.2]}];
const verdict={approve:true,title:'Gate 16 sign',change:'Pale sign',limits:'Size estimated',
  preservesStyle:true,normalScale:true,recognizable:true,baseline:'stylized'};
const score={previous:50,current:20,change:42,improved:true};

test('a legacy photo can support multiple changes and retain uncertainty across reads',()=>{
  const items=[item,{...item,feature:'counter-trim'},{...item,feature:'steel',basis:'inferred'}];
  const first=integrate({pr:'prior'},items,scan);
  assert.equal(first.pr,'prior');
  assert.equal(pendingFeature(first).feature,item.feature);
  const second=resolveFeature(first,item.feature,{pr:'one'});
  assert.equal(pendingFeature(second).feature,'counter-trim');
  const last=resolveFeature(second,'counter-trim',{hold:'uncertain'});
  assert.ok(done(last));
  const again=integrate(last,items,{...scan,model:'later'});
  assert.equal(again.observations[0].pr,'one');
  assert.equal(again.observations[1].history[0].hold,'uncertain');
  assert.equal(again.observations[2].status,'held');
  assert.equal(again.scans.length,2);
  assert.throws(()=>integrate(null,[item,item],scan));
  assert.throws(()=>resolveFeature(second,item.feature,{pr:'two'}));
});
test('camera match needs distinct spaced landmarks on both images',()=>{
  assert.equal(alignment(landmarks),0);
  assert.equal(alignment([landmarks[0],landmarks[0]]),null);
  assert.equal(alignment([]),null);
  assert.ok(alignment([landmarks[0],{...landmarks[1],render:[.9,.8]}])>.12);
});
test('prioritize high-confidence placeholder improvements and hold an inaccessible view',async()=>{
  const book=integrate(null,[{...item,baseline:'specific'},
    {...item,feature:'other',baseline:'placeholder'}],scan);
  assert.equal(pendingFeature(book).feature,'other');
  const actions=[];
  await reviewPhoto({task:{item},home:tmpdir(),execute:args=>{actions.push(args[0]);return false;},
    agent:()=>({proceed:true,pose:[-300,0,-310,0,2],alternate:[-306,0,-310,0,2]})});
  assert.deepEqual(actions,['before','hold']);
});
test('only the observed region is scored, and unchanged or worse images fail',async()=>{
  const image=background=>sharp({create:{width:100,height:100,channels:3,background}}).png().toBuffer();
  const [dark,light,white]=await Promise.all(['black','#eee','white'].map(image));
  assert.ok((await compare(white,dark,light,box,box)).improved);
  assert.ok(!(await compare(white,light,dark,box,box)).improved);
  assert.ok(!(await compare(white,dark,dark,box,box)).improved);
  assert.throws(()=>validateBox([0,0,2,1]));
});
test('large gains on generic artwork are advisory only, with a higher bar for stylized details',()=>{
  const patch="diff --git a/airport/inside/shops.js b/airport/inside/shops.js\n-['Cafe', '#111111']\n+['Cafe', '#ffee11']";
  const args={item,patch,baseline:'stylized',verdict,scores:[score,score],attempt:1,error:.04};
  assert.equal(triage(args).route,'independent review candidate');
  for(const change of [{baseline:'specific'},{attempt:2},{error:null},{conflict:true},
    {patch:patch+'\n+draw()'},{verdict:{...verdict,recognizable:false}},{scores:[score,{...score,current:39}]}])
    assert.equal(triage({...args,...change}).route,'human');
  assert.equal(triage({...args,baseline:'placeholder',verdict:{...verdict,baseline:'placeholder'},
    scores:[score,{...score,current:39}]}).route,'independent review candidate');
});
test('conflicting evidence is held without a render',async()=>{
  const actions=[];
  await reviewPhoto({task:{item},execute:args=>actions.push(args),agent:()=>({proceed:true,conflict:true,finding:'Different signs'})});
  assert.equal(actions[0][0],'hold');
  assert.ok(actions[0][2].conflict);
});
test('paired renders, one bounded retry, rollback and opt-in publication',async()=>{
  const old=process.cwd(),dir=mkdtempSync(join(tmpdir(),'aus-review-'));
  try{
    process.chdir(dir);
    mkdirSync('airport/inside',{recursive:true});
    const file='airport/inside/model.js',original="color('#171619');",replacement="color('#212124');";
    for(const [approve,publish] of [[false,true],[true,false],[true,true]]){
      writeFileSync(file,original);
      const edit={edits:[{file,original,replacement}]};
      const answers=[{proceed:true,pose:[-289,-8,-296,-4,3.1],alternate:[-300,-6,-296,-4,3]},
        {visible:true,landmarks:[],correction:[-288,-7,-296,-4,3]},
        {visible:true,baseline:'stylized',landmarks,box,alternateBox:box},edit,edit,{...verdict,approve}];
      const actions=[];
      let count=0;
      await reviewPhoto({task:{...row,item},home:dir,photo:'private.jpg',publish,patch:()=>replacement,
        execute:args=>actions.push(args[0]),measure:()=>++count<=2?{...score,improved:false}:score,
        agent:()=>answers.shift()});
      assert.equal(answers.length,0);
      assert.equal(readFileSync(file,'utf8'),approve?replacement:original);
      assert.deepEqual(actions,['before','before','after','after',...(!approve?['hold']:publish?['assessed','publish']:['assessed'])]);
    }
  }finally{process.chdir(old);rmSync(dir,{recursive:true,force:true});}
});

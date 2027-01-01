import test from 'node:test';
import assert from 'node:assert/strict';
import {planner,evaluateStep} from '../tools/visitor-explore.mjs';

test('the grounds explorer prefers unvisited transitions and repeats from its seed',()=>{
  const run=seed=>{
    const p=planner(seed);
    const options=['orbit','in','out','pan'].map(kind=>({kind}));
    const choices=Array.from({length:15},()=>p.choose({mode:'field',options}));
    assert.equal(new Set(choices.map(a=>a.kind)).size,4);
    assert.ok(p.edges.size>5);
    return choices;
  };
  assert.deepEqual(run(44),run(44));
  assert.notDeepEqual(run(44),run(45));
});
test('the explorer detects follow-camera drift, missed selection and blocked navigation',()=>{
  const normal={flags:[],pose:[905,3982,640,-535,0,640,48],blocked:[]};
  const check=(kind,delta={})=>evaluateStep({kind,id:'abc'},normal,{...normal,...delta});
  assert.deepEqual(check('overview'),[]);
  assert.deepEqual(check('overview',{selected:'abc',pose:[905,3982,360,-535,0,360,48],blocked:['SWA345']}),
    ['Overview still tracking or panel open','Overview target displaced','Runway label unreachable']);
  assert.deepEqual(check('select',{selected:'abc'}),[]);
  assert.deepEqual(check('select',{selected:'def'}),['Flight selection failed']);
  assert.deepEqual(check('flights'),['Flights toggle failed']);
  assert.deepEqual(check('orbit'),['Camera input had no effect']);
  assert.deepEqual(check('overview',{expected:['AA'],labels:[]}),['Missing runway labels']);
  assert.deepEqual(check('escape-panel',{feed:true}),['Escape left Flights open']);
  const wide={...normal,ends:Array(4).fill([.8,.4,.9])};
  assert.deepEqual(evaluateStep({kind:'resize'},wide,{...wide,ends:[[1.4,.4,.9]]}),['Runway ends lost after resizing']);
});
test('a failure increases exploration of that action in a new view',()=>{
  const p=planner(123);
  const action={kind:'zoom'};
  p.feedback(action,['Selection off screen']);
  assert.equal(p.choose({mode:'follow',options:[{kind:'other'},action]}).kind,'zoom');
});

// Exercise the real builder, maps, index and deadline with in-memory storage
// and a simulated helper. Never create a live job or write to a course.
import test from 'node:test';
import assert from 'node:assert/strict';
import {registerHooks} from 'node:module';
import {brainHash} from '../extension/brain-state.js';
globalThis.self=globalThis;
globalThis.DOMMatrix??=class{};
globalThis.window=new EventTarget();
globalThis.navigator??={};
if(!navigator.locks)navigator.locks={request:(_,options,fn)=>fn()};
const records=new Map(),output=new Map();
const getBrainRecord=async(c,t,id)=>structuredClone(records.get([c,t,id].join('|')));
const putBrainRecord=async(c,t,id,v)=>records.set([c,t,id].join('|'),structuredClone(v));
const course='497';
const items=['Lecture 1','Exam'].map((title,i)=>({courseKey:course,sourceKey:'doc'+i,versions:[{id:'v'+i,title,text:i?'Question 1. Apply the mean filter.':'Mean filters smooth images by averaging.'}]}));
const current=()=>items.map(i=>i.versions.at(-1));
const client={
 async folder({action,buildId}){
  if(action==='catalogue')return {entries:items.map(i=>({sourceKey:i.sourceKey,versionId:i.versions.at(-1).id,path:i.sourceKey}))};
  if(action==='derived-publish')output.set('published',buildId);
  else assert.equal(action,'derived-inventory');
 },
 async write(path,value){output.set(path,structuredClone(value));},
 async ask(_,data){
  return {rows:data.groups.map(({key,title,excerpts:[p]})=>{
   const exam=title==='Exam';
   return [key,p.pageId,'Mean filter',exam?'past':'none',p.text.slice(0,20),'','Compute a local average',exam?'Question 1':''];
  })};
 }
};
globalThis.fixture={brainClient:()=>client,brainModel:()=>({model:'fixture'}),courseBrainItems:async()=>structuredClone(items),getBrainRecord,putBrainRecord,brainHash};
const stubs={
 './brain-client.js':'brainClient,brainModel',
 './brain-state.js':'getBrainRecord,putBrainRecord,brainHash',
 './desktop-brain.js':'courseBrainItems'
};
const hook=registerHooks({resolve(name,context,next){
 if(context.parentURL?.endsWith('/brain-builder.js')&&Object.hasOwn(stubs,name)){
  return {url:'data:text/javascript,'+encodeURIComponent('export const {'+stubs[name]+'}=globalThis.fixture;'),shortCircuit:true};
 }
 return next(name,context);
}});
const {buildBrain,CORE_LIMIT}=await import('../extension/brain-builder.js');
hook.deregister();
const run=(options={})=>buildBrain(course,['doc0','doc1'],'fixture',options);
const record=type=>getBrainRecord(course,type,'current');

test('only validated cores publish, warm runs reuse results and missed deadlines keep the last active Brain',async()=>{
 const progress=[];
 const cold=await run({onBuildProgress:p=>progress.push(p)});
 assert.equal(cold.status,'complete');assert.equal(cold.stats.requests,1);
 assert.equal(output.get('published'),cold.id);
 assert.ok(progress.some(p=>p.phase==='materials'&&Number.isFinite(p.stats.firstCitationMs)));
 assert.equal((await record('focus-preview')).status,'partial');
 const warm=await run();assert.equal(warm.stats.requests,0);assert.equal(warm.stats.reused,2);
 assert.equal((await record('progress')).phase,'complete');
 assert.ok((await record('progress')).stats.coreMs<CORE_LIMIT);
 current()[1].text='Changed paper without the expected question heading.';
 current()[1].id='changed';
 const partial=await run();assert.equal(partial.status,'partial');assert.equal(partial.stats.reused,1);
 assert.equal((await record('active')).id,warm.id);
 assert.equal((await record('progress')).phase,'partial');
 const controller=new AbortController();
 await assert.rejects(run({signal:controller.signal,onBuildProgress:()=>controller.abort()}),{name:'AbortError'});
 assert.equal((await record('progress')).phase,'paused');
 const now=Date.now;
 try{
  await assert.rejects(run({onBuildProgress:()=>{Date.now=()=>now()+CORE_LIMIT;}}),/target missed/);
 }finally{Date.now=now;}
 assert.equal((await record('progress')).phase,'missed');
 assert.equal((await record('active')).id,warm.id);assert.equal(output.get('published'),warm.id);
});

test('fresh builds isolate cached notes and model receipts, then resume only their own generation',async()=>{
 records.clear();output.clear();
 current()[1].id='restored-paper';
 current()[1].text='Question 1. Apply the mean filter.';
 const requestIds=[];
 const ask=client.ask;
 client.ask=async(...args)=>{requestIds.push(args[1].generation);return ask(...args);};
 try{
  const first=await run();
  assert.ok(first.generation);
  assert.equal(first.stats.requests,1);
  assert.equal((await run()).stats.requests,0);
  const old=await record('active');
  assert.equal(old.generation,first.generation);
  const stop=new AbortController();
  await assert.rejects(run({fresh:true,signal:stop.signal,onBuildProgress:p=>{
   if(p.stats.done===2)stop.abort();
  }}),{name:'AbortError'});
  const paused=await record('progress');
  assert.equal(paused.phase,'paused');
  assert.notEqual(paused.generation,first.generation);
  assert.deepEqual(await record('active'),old);
  assert.deepEqual(requestIds,[first.generation,paused.generation]);
  const resumed=await run();
  assert.equal(resumed.generation,paused.generation);
  assert.equal(resumed.runKind,'resume');
  assert.equal(resumed.stats.reused,2);
  assert.equal(resumed.stats.requests,0);
  const fresh=await run({fresh:true});
  assert.equal(fresh.stats.reused,0);
  assert.equal(fresh.stats.requests,1);
  assert.notEqual(fresh.generation,resumed.generation);
  assert.equal((await record('active')).generation,fresh.generation);
  assert.equal((await run()).stats.requests,0);
 }finally{client.ask=ask;}
});

test('older algorithms and unversioned checkpoints stay readable but never seed a new run',async()=>{
 const {buildPlan,BRAIN_ALGORITHM}=await import('../extension/brain-version.js');
 for(const algorithm of [undefined,'older']){
  const legacy={id:'legacy',generation:'prior',algorithm};
  const paused={...legacy,phase:'paused'};
  await putBrainRecord(course,'progress','current',paused);
  await putBrainRecord(course,'active','current',legacy);
  const plan=buildPlan(paused,legacy);
  assert.ok(plan.outdated);
  assert.equal(plan.resumable,false);
  assert.equal(plan.label,'Rebuild from scratch');
  const currentBuild=await run();
  assert.equal(currentBuild.stats.reused,0);
  assert.equal(currentBuild.algorithm,BRAIN_ALGORITHM);
  assert.notEqual(currentBuild.generation,legacy.generation);
  assert.equal(buildPlan(await record('progress'),await record('active')).label,'Update Brain');
 }
});

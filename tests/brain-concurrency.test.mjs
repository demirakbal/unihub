import test from 'node:test';
import assert from 'node:assert/strict';
import {mapBrainWork,BRAIN_CONCURRENCY} from '../extension/brain-parallel.js';
import {BrainAnalysisQueue} from '../tutor-host/brain-analysis-queue.mjs';
test('three document workers and helper slots remain bounded; Pause stops pending work',async()=>{
 const queue=new BrainAnalysisQueue(BRAIN_CONCURRENCY),controller=new AbortController();
 let entered=0,peak=0,running=0;
 const job=mapBrainWork(Array.from({length:30},(_,i)=>i),()=>queue.run(controller.signal,()=>{},async signal=>{
  entered++;running++;peak=Math.max(peak,running);
  try{await new Promise((resolve,reject)=>signal.addEventListener('abort',()=>reject(signal.reason),{once:true}));}finally{running--;}
 }),{signal:controller.signal});
 await new Promise(resolve=>setImmediate(resolve));
 assert.equal(entered,3);assert.equal(peak,3);
 controller.abort();await assert.rejects(job,{name:'AbortError'});
 assert.equal(entered,3);assert.equal(queue.size,0);assert.equal(running,0);
});
test('an unconfirmed stop is not hidden by another worker acknowledging Pause',async()=>{
 const controller=new AbortController();
 const job=mapBrainWork([0,1],async n=>{if(n===0){controller.abort();throw controller.signal.reason;}await new Promise(r=>setImmediate(r));throw Object.assign(Error('Stop not confirmed'),{code:'BRAIN_STOP_UNCONFIRMED'});},{signal:controller.signal});
 await assert.rejects(job,{code:'BRAIN_STOP_UNCONFIRMED'});
});

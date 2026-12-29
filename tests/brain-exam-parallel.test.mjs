import test from 'node:test';
import assert from 'node:assert/strict';
import {buildExamMap} from '../extension/brain-exam.js';
test('exam evidence batches overlap, retain order, and resume saved parts',async()=>{
 const entries=Array.from({length:4},(_,i)=>({sourceKey:'s'+i,title:'Exam '+i,content:'x'.repeat(45000),locations:[]}));
 const inventory=entries.map(e=>({sourceKey:e.sourceKey})),selection={sourceKeys:inventory.map(x=>x.sourceKey),uncertainties:[]};
 const cache=new Map(),records={get:async(c,t,k)=>cache.get(k),put:async(c,t,k,v)=>cache.set(k,v)};
 let running=0,peak=0,calls=0;
 const client={ask:async(prompt,data)=>{
  calls++;running++;peak=Math.max(peak,running);
  await new Promise(r=>setTimeout(r,data.evidence?.[0].sourceKey==='s0'?30:5));running--;
  if(data.maps){assert.deepEqual(data.maps.map(m=>m.summary),['s0','s1','s2','s3']);return {summary:'merged',topics:[],uncertainties:[]};}
  return {summary:data.evidence[0].sourceKey,topics:[],uncertainties:[]};
 }};
 const input={inventory,selection,entries,unavailable:[]};
 await buildExamMap(client,'991199',input,async()=>{},records);
 assert.equal(peak,3);assert.equal(calls,5);
 await buildExamMap(client,'991199',input,async()=>{},records);assert.equal(calls,5);
});

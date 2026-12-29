import test from 'node:test';
import assert from 'node:assert/strict';
import {BrainThroughput} from '../extension/brain-throughput.js';
import {mapBrainWork} from '../extension/brain-parallel.js';
test('throughput trials grow only with saturated successful samples and stop on regression',()=>{
 const tune=new BrainThroughput();
 const sample=(ms=1000)=>{const tickets=Array.from({length:tune.limit},()=>tune.begin());for(const t of tickets)tune.finish(t,{durationMs:ms,output:1000});};
 for(let i=0;i<6;i++)sample();assert.equal(tune.limit,6);
 for(let i=0;i<12;i++)sample(1000);assert.equal(tune.limit,10);
 for(let i=0;i<20;i++)sample(5000);assert.equal(tune.limit,6);
 assert.equal(tune.stopped,true);
});
test('throttling lowers admission; cancelled and unsaturated work never tunes upward',()=>{
 const tune=new BrainThroughput();
 for(let i=0;i<40;i++){const t=tune.begin();tune.finish(t,{durationMs:100,output:1000});}
 assert.equal(tune.limit,3);
 const t=tune.begin();tune.finish(t,{status:429});assert.equal(tune.limit,1);
});
test('healthy saturated trials can reach twenty, but short recovered receipts cannot',()=>{
 const tune=new BrainThroughput();
 for(let wave=0;wave<6+12+20;wave++){
  const tickets=Array.from({length:tune.limit},()=>tune.begin());
  for(const ticket of tickets)tune.finish(ticket,{durationMs:1000,output:1000});
 }
 assert.equal(tune.limit,20);
 const cached=new BrainThroughput();
 for(let wave=0;wave<50;wave++){
  const tickets=Array.from({length:3},()=>cached.begin());
  for(const ticket of tickets)cached.finish(ticket,{durationMs:0,output:1000});
 }
 assert.equal(cached.limit,3);assert.equal(cached.samples.length,0);
});
test('memory limit prevents concurrent large documents; output order remains stable',async()=>{
 let weight=0,peak=0;
 const result=await mapBrainWork([6,6,2,2],async(n,i)=>{
  weight+=n;peak=Math.max(peak,weight);await new Promise(r=>setTimeout(r,i===0?10:1));weight-=n;return i;
 },{concurrency:()=>20,weight:x=>x,maxWeight:10});
 assert.ok(peak<=10);assert.deepEqual(result,[0,1,2,3]);
});
test('failure drains started work and launches no additional documents',async()=>{
 const started=[],finished=[];
 await assert.rejects(mapBrainWork([0,1,2,3],async i=>{started.push(i);if(!i)throw Error('fail');await new Promise(r=>setTimeout(r,5));finished.push(i);},{concurrency:()=>2}),/fail/);
 assert.deepEqual(started,[0,1]);assert.deepEqual(finished,[1]);
});

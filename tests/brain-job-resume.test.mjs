import test from 'node:test';
import assert from 'node:assert/strict';
import {webcrypto} from 'node:crypto';
import {brainJob} from '../extension/brain-job-client.js';
globalThis.crypto ||= webcrypto;
function fixture(state){
 const records=new Map([['key',{id:'paused-request',state:'pending'}]]),calls=[];
 return {calls,options:{records:{hash:async()=> 'key',get:async()=>records.get('key'),put:async(_course,_type,key,value)=>records.set(key,value)},exchange:async request=>{
  calls.push(request);
  if(request.action==='status')return state;
  assert.equal(request.action,'start');assert.notEqual(request.id,'paused-request');
  return {state:'completed',result:{message:{content:'saved result'}}};
 }}};
}
test('one Resume replaces a confirmed cancelled model request with a new receipt',async()=>{
 const h=fixture({state:'cancelled',error:'Paused by user'});
 const result=await brainJob('123','/api/chat',{messages:[]},h.options);
 assert.equal(result.message.content,'saved result');
 assert.deepEqual(h.calls.map(c=>c.action),['status','start']);
});
test('Resume reuses a completed response without starting another request',async()=>{
 const h=fixture({state:'completed',result:{message:{content:'earlier result'}}});
 const result=await brainJob('123','/api/chat',{messages:[]},h.options);
 assert.equal(result.message.content,'earlier result');assert.equal(h.calls.length,1);
});
test('an interrupted Desktop mutation is not replayed on Resume',async()=>{
 const h=fixture({state:'interrupted',error:'Outcome unknown'});
 await assert.rejects(brainJob('123','/api/brain',{action:'write'},h.options),/Outcome unknown/);
 assert.equal(h.calls.length,1);
});
test('Pause waits for helper cancellation acknowledgement',async()=>{
 const controller=new AbortController(),h=fixture(null);let stopped=false,polls=0;
 h.options.signal=controller.signal;
 h.options.exchange=async request=>{
  if(request.action==='cancel')return {state:'running'};
  if(!controller.signal.aborted){controller.abort();throw controller.signal.reason;}
  polls++;stopped=true;return {state:'cancelled'};
 };
 await assert.rejects(brainJob('123','/api/chat',{messages:[]},h.options),{name:'AbortError'});
 assert.equal(stopped,true);assert.equal(polls,1);
});
test('Pause reports an unconfirmed stop when cancellation cannot reach the helper',async()=>{
 const controller=new AbortController(),h=fixture(null);h.options.signal=controller.signal;
 h.options.exchange=async request=>{if(request.action==='cancel')throw new TypeError('offline');controller.abort();throw controller.signal.reason;};
 await assert.rejects(brainJob('123','/api/chat',{messages:[]},h.options),{code:'BRAIN_STOP_UNCONFIRMED'});
});
test('one Resume handles a recovered request that finishes cancelling during polling',async()=>{
 const h=fixture(null);let polls=0,starts=0;
 h.options.exchange=async request=>{
  if(request.action==='status')return ++polls===1?{state:'running',progress:{phase:'cancelling'}}:{state:'cancelled'};
  starts++;assert.equal(request.action,'start');assert.notEqual(request.id,'paused-request');
  return {state:'completed',result:{message:{content:'continued'}}};
 };
 const result=await brainJob('123','/api/chat',{messages:[]},h.options);
 assert.equal(result.message.content,'continued');assert.equal(starts,1);
});

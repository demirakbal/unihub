import test from 'node:test';
import assert from 'node:assert/strict';
import {activityWatchdog,providerActivity,brainRequest} from '../extension/brain-transport.js';
test('progress resets inactivity indefinitely; close clears deadline',()=>{
 let fire,cleared=0,expired=0;const w=activityWatchdog(()=>expired++,600000,{set(fn){fire=fn;return 1;},clear(){cleared++;}});
 for(let i=0;i<100;i++)w.touch();assert.equal(expired,0);w.close();assert.ok(cleared>=102);
});
test('idle expiry fires and cannot restart',()=>{
 let fire,count=0,sets=0;const w=activityWatchdog(()=>count++,10,{set(fn){sets++;fire=fn;},clear(){}});fire();w.touch();assert.equal(count,1);assert.equal(sets,1);
});
test('keepalives and duplicate lifecycle events are not model progress',()=>{
 const activity=providerActivity();assert.equal(activity({type:'ping'}),false);
 assert.equal(activity({type:'response.created'}),true);assert.equal(activity({type:'response.created'}),false);
 assert.equal(activity({type:'response.reasoning_summary_text.delta',delta:'Working'}),true);
 assert.equal(activity({type:'response.output_text.delta',delta:''}),false);
});
function fixture(frames,{interval=5}={}){return async (_url,{signal})=>{
 let timer;const stream=new ReadableStream({start(c){signal.addEventListener('abort',()=>{clearInterval(timer);c.error(signal.reason);},{once:true});let i=0;timer=setInterval(()=>{if(i<frames.length)c.enqueue(new TextEncoder().encode(JSON.stringify(frames[i++])+'\n'));},interval);},cancel(){clearInterval(timer);}});
 return new Response(stream,{headers:{'Content-Type':'application/x-ndjson'}});
};}
test('response can exceed inactivity window while real progress continues',async()=>{
 const result=await brainRequest('fixture',{}, {idleMs:40,fetcher:fixture([...Array(15).fill({type:'progress'}),{type:'result',status:200,data:{message:{content:'{}'}}}])});assert.equal(result.message.content,'{}');
});
test('silent provider times out and keepalive does not extend it',async()=>{
 await assert.rejects(brainRequest('fixture',{}, {idleMs:20,fetcher:fixture(Array(20).fill({type:'heartbeat'}))}),{name:'TimeoutError'});
});
test('Pause interrupts active stream promptly',async()=>{
 const controller=new AbortController();const promise=brainRequest('fixture',{}, {signal:controller.signal,idleMs:1000,fetcher:fixture(Array(100).fill({type:'progress'}))});setTimeout(()=>controller.abort(),15);await assert.rejects(promise,{name:'AbortError'});
});
test('Pause before request prevents fetch',async()=>{
 const controller=new AbortController();controller.abort();await assert.rejects(brainRequest('fixture',{}, {signal:controller.signal,fetcher(){assert.fail('must not fetch');}}),{name:'AbortError'});
});
test('explicit helper inactivity error reaches resumable timeout recovery',async()=>{
 await assert.rejects(brainRequest('fixture',{}, {fetcher:fixture([{type:'result',status:502,data:{error:'No progress',code:'BRAIN_IDLE_TIMEOUT'}}])}),{name:'TimeoutError'});
});

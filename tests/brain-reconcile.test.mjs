import test from 'node:test';
import assert from 'node:assert/strict';
import {reconcileReadings,applyReconciliation} from '../extension/brain-reconcile.js';
const entries=Array.from({length:4},(_,i)=>({title:'Skill '+i,content:('Important skill '+i+'; ').repeat(50),role:'lecture',weeks:[],topics:[],sources:['p'+i],generatedExplanation:false}));
const coverage=entries.map(e=>({id:e.sources[0],decision:'keep',reason:'Exam skill'}));
function fixture(){const cache=new Map(),calls=[];return {cache,calls,options:{readings:[{entries,coverage,needsReview:[]}],hash:async x=>JSON.stringify(x),get:async(t,k)=>structuredClone(cache.get(t+k)),put:async(t,k,v)=>cache.set(t+k,structuredClone(v)),request:async data=>{calls.push(data);return {groups:[{title:'Connected skills',summary:'All supplied skills remain connected.',evidenceIds:data.evidence.map(e=>e.evidenceId)}],needsReview:[]};}}};}
test('timeout reduces saved evidence without losing original coverage or any source references',async()=>{const h=fixture(),request=h.options.request;let first=true;h.options.request=async(...args)=>{if(first){first=false;const e=Error('signal timed out');e.name='TimeoutError';throw e;}return request(...args);};const r=await reconcileReadings(h.options);assert.deepEqual(r.coverage,coverage);assert.deepEqual(new Set(r.entries.flatMap(e=>e.sources)),new Set(['p0','p1','p2','p3']));assert.ok(h.calls.every(c=>c.evidence.length<=2));const count=h.calls.length;await reconcileReadings(h.options);assert.equal(h.calls.length,count);});
test('interrupted reduction remembers timeout and completed smaller groups on resume',async()=>{const h=fixture(),request=h.options.request;let n=0;h.options.request=async(...args)=>{n++;if(n===1){const e=Error('signal timed out');e.name='TimeoutError';throw e;}if(n===3)throw Error('Connection lost');return request(...args);};await assert.rejects(reconcileReadings(h.options),/Connection lost/);const after=n;const result=await reconcileReadings(h.options);assert.equal(n-after,2);assert.equal(result.coverage.length,4);});
test('grouping cannot silently drop or duplicate a saved evidence entry',()=>{assert.throws(()=>applyReconciliation({groups:[{title:'x',summary:'x',evidenceIds:[1]}],needsReview:[]},entries));assert.throws(()=>applyReconciliation({groups:[{title:'x',summary:'x',evidenceIds:[1,2,3,3]}],needsReview:[]},entries));});
test('user cancellation never triggers timeout recovery',async()=>{const h=fixture(),c=new AbortController();h.options.signal=c.signal;h.options.request=async()=>{c.abort();const e=Error('timeout');e.name='TimeoutError';throw e;};await assert.rejects(reconcileReadings(h.options),{name:'AbortError'});assert.equal(h.cache.size,0);});
test('a small leaf timeout is retryable on the next resume',async()=>{const h=fixture();h.options.readings=[{entries:entries.slice(0,1),coverage:coverage.slice(0,1),needsReview:[]}];const request=h.options.request;let first=true;h.options.request=async(...args)=>{if(first){first=false;const e=Error('timeout');e.name='TimeoutError';throw e;}return request(...args);};await assert.rejects(reconcileReadings(h.options),/small reconciliation/);const result=await reconcileReadings(h.options);assert.equal(result.coverage.length,1);});

test('recursive reconciliation retains singleton evidence verbatim instead of generating it again',async()=>{
 const h=fixture();
 const original=[
  {title:'Normal transform',content:'Use (M^-1)^T n; M must be invertible. Diagram arrow is unresolved.',role:'lecture',weeks:['3'],topics:['Normals'],sources:['p1'],generatedExplanation:false},
  {title:'Lighting',content:'Normalize n before n dot l. Question 2(b), 5 marks.',role:'past paper',weeks:['2'],topics:['Lighting'],sources:['p2'],generatedExplanation:false}
 ];
 h.options.readings=[{entries:original,coverage:[{id:'p1',decision:'uncertain',reason:'Arrow unreadable'},{id:'p2',decision:'keep',reason:'Question'}],needsReview:['p1']}];
 let first=true;const inputs=[];
 h.options.request=async data=>{
  if(first){first=false;const e=Error('timeout');e.name='TimeoutError';throw e;}
  inputs.push(data.evidence);
  return {groups:[{title:'Normals and lighting',summary:data.evidence.map(e=>e.content).join('\n'),evidenceIds:data.evidence.map(e=>e.evidenceId)}],needsReview:[]};
 };
 const result=await reconcileReadings(h.options);
 assert.equal(inputs.length,1,'only the cross-topic merge needs a model call');
 assert.deepEqual(inputs[0].map(e=>e.content),original.map(e=>e.content));
 assert.deepEqual(result.needsReview,['p1']);
 assert.equal(result.coverage[0].decision,'uncertain');
 assert.deepEqual(result.entries[0].sources,['p1','p2']);
});

test('atomic timeout recovery is bounded and remains retryable after cancellation or failure',async()=>{
 const h=fixture();h.options.readings=[{entries:entries.slice(0,2),coverage:coverage.slice(0,2),needsReview:[]}];
 let calls=0;h.options.request=async()=>{calls++;const e=Error('timeout');e.name='TimeoutError';throw e;};
 await assert.rejects(reconcileReadings(h.options),{name:'TimeoutError'});
 assert.equal(calls,2);
 const controller=new AbortController();controller.abort();
 await assert.rejects(reconcileReadings({...h.options,signal:controller.signal}),{name:'AbortError'});
 assert.equal(calls,2);
 h.options.request=async data=>({groups:[{title:'Connected',summary:'Keep both distinct skills.',evidenceIds:data.evidence.map(e=>e.evidenceId)}],needsReview:[]});
 const result=await reconcileReadings(h.options);
 assert.deepEqual(result.entries[0].sources,['p0','p1']);
});

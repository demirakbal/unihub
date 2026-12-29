import test from 'node:test';
import assert from 'node:assert/strict';
import {MODEL_EFFORTS,MODEL_LABELS,requestModel} from '../extension/tutor-models.js';
import {preferenceKey,readModelDefault,saveModelDefault} from '../extension/model-preferences.js';
import {brainModel} from '../extension/brain-client.js';
import {brainBody,inspectBrainRequest} from '../extension/brain-request-budget.js';
import {runBrainAnalysis} from '../tutor-host/brain-analysis.mjs';

const chat={model:'gpt-6.2-sol',effort:'medium'},brain={model:'gpt-6.3-astra',effort:'high'};
const removed=['gpt-6.1-sol','gpt-6-astra','gpt-6-sol','gpt-6-luna'];
function storage(t){
 const items=new Map();
 const saved=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
 Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>items.get(k),setItem:(k,v)=>items.set(k,v)}});
 globalThis.window=new EventTarget();
 t.after(()=>{
  delete globalThis.window;
  if(saved)Object.defineProperty(globalThis,'localStorage',saved);
  else delete globalThis.localStorage;
 });
 return items;
}
test('only the two requested models can be selected and sent',()=>{
 assert.deepEqual(MODEL_LABELS,{[chat.model]:'GPT-6.2 Sol',[brain.model]:'GPT-6.3 Astra'});
 assert.deepEqual(Object.keys(MODEL_EFFORTS),Object.keys(MODEL_LABELS));
 assert.deepEqual(requestModel({}),chat);
 assert.deepEqual(requestModel({brainProgress:true}),brain);
 for(const model of [...removed,'constructor'])assert.throws(()=>requestModel({model}),/Unsupported/);
 for(const model of Object.keys(MODEL_LABELS))assert.throws(()=>requestModel({model,reasoningEffort:'none'}),/Unsupported/);
});
test('fresh settings and saved obsolete models use the new independent defaults',t=>{
 const items=storage(t);
 for(const model of [null,...removed]){
  if(model)for(const purpose of ['brain','tutor'])items.set(preferenceKey(purpose),JSON.stringify({model,effort:'low'}));
  assert.deepEqual(readModelDefault('tutor'),chat);
  assert.deepEqual(readModelDefault('brain'),brain);
  assert.deepEqual(brainModel(),{model:brain.model,reasoningEffort:'high'});
 }
 saveModelDefault('tutor',brain);
 assert.deepEqual(readModelDefault('tutor'),brain);
 saveModelDefault('brain',chat);
 assert.deepEqual(readModelDefault('brain'),chat);
 assert.throws(()=>saveModelDefault('brain',{model:removed[0],effort:'high'}));
});
test('the Astra request budget remains distinct from Sol',()=>{
 assert.equal(inspectBrainRequest('read',{}, {},brain).contextBudget,800000);
 assert.equal(inspectBrainRequest('read',{}, {},chat).contextBudget,200000);
});
test('Brain sends Astra high through the native helper exactly once, with a simulated response',async t=>{
 storage(t);
 const sent=[];
 t.mock.method(globalThis,'fetch',async(url,options)=>{
  sent.push(JSON.parse(options.body));
  return new Response('data: {"type":"response.output_text.delta","delta":"{}"}\n\ndata: {"type":"response.completed","response":{}}\n\n');
 });
 const options={signal:new AbortController().signal,onProgress:()=>{},token:async()=>'synthetic'};
 const body=brainBody('Test',{units:[]},{},brainModel());
 const response=await runBrainAnalysis(body,options);
 assert.equal(sent[0].model,brain.model);assert.equal(sent[0].reasoning.effort,'high');
 assert.equal(response.model,brain.model);assert.equal(response.reasoningEffort,'high');
 await assert.rejects(runBrainAnalysis({...body,model:removed[1]},options),/Unsupported/);
 assert.equal(sent.length,1);
});

import test from 'node:test';
import assert from 'node:assert/strict';
import {preparedDocumentBatches,splitPrepared,fitsBrainRequest,brainBody,jsonBytes,BRAIN_WIRE_BYTES} from '../extension/brain-request-budget.js';
const units=Array.from({length:100},(_,i)=>({id:'p'+i,text:'Exam method '+i}));
async function collect(units,options){const out=[];for await(const part of preparedDocumentBatches(units,options))out.push(part);return out;}
test('small pages pack beyond 32; large encoded pages split by measured bytes without rereading',async()=>{
 for(const bytes of [10,200]){
  const reads=[];const groups=await collect(units,{read:async us=>{reads.push(us[0].id);return {units:us.map(u=>({...u,imageIndex:1})),images:['A'.repeat(bytes)]};},fits:input=>jsonBytes(input)<=12000});
  assert.deepEqual(groups.flatMap(x=>x.group.map(u=>u.id)),units.map(u=>u.id));assert.equal(reads.length,100);
  if(bytes===10)assert.equal(groups.length,1);else assert.ok(groups.length>1);
  for(const {input} of groups)input.units.forEach((u,i)=>assert.equal(u.imageIndex,i+1));
 }
});
test('actual encoding, metadata and context are included in fit checks',()=>{
 const settings={model:'gpt-6.3-astra'},data={units:units.slice(0,70)};
 assert.equal(fitsBrainRequest('review',data,{images:Array(70).fill('AAAA')},settings),true);
 assert.equal(fitsBrainRequest('review',data,{images:Array(200).fill('AAAA')},settings),false);
 assert.ok(jsonBytes(brainBody('review',data,{images:['AAAA']},settings))<BRAIN_WIRE_BYTES);
 assert.equal(fitsBrainRequest('review',{text:'文'.repeat(300000)}, {},settings),false);
});
test('one oversized page stops explicitly without skipping it',async()=>{
 await assert.rejects(collect(units,{read:async us=>({units:us,images:[]}),fits:()=>false}),/no content was skipped/);
});
test('splitting a rejected prepared request preserves images and indexes without rendering again',()=>{
 const input={units:units.slice(0,4).map((u,i)=>({...u,imageIndex:i+1})),images:['a','b','c','d']};
 const [a,b]=splitPrepared(input,2);assert.deepEqual(a.images,['a','b']);assert.deepEqual(b.images,['c','d']);assert.equal(b.units[0].imageIndex,1);
});
test('Pause while packing cancels before another original is rendered',async()=>{
 const controller=new AbortController();let reads=0;
 await assert.rejects(collect(units,{signal:controller.signal,read:async us=>{reads++;controller.abort();return {units:us,images:[]};},fits:()=>true}),{name:'AbortError'});assert.equal(reads,1);
});

test('fast wire sizing equals actual UTF-8 JSON body size including files and image data URLs',async()=>{
 const {inspectBrainRequest}=await import('../extension/brain-request-budget.js');
 const data={units:[{id:'ü1',text:'公式 and quotes " and newline\n'}]},settings={model:'gpt-6.3-astra',reasoningEffort:'high'};
 const attachments={images:['data:image/jpeg;base64,AAABBB==','CCCC'],files:[{format:'pdf',filename:'éxam.pdf',data:'JVBERi0='}]};
 const stats=inspectBrainRequest('Inspect equations',data,attachments,settings);
 assert.equal(stats.wireBytes,jsonBytes(brainBody('Inspect equations',data,attachments,settings)));
 assert.equal(stats.fits,true);
});
test('diagnostics distinguish context, wire and coverage limits without changing defaults',async()=>{
 const {inspectBrainRequest}=await import('../extension/brain-request-budget.js');
 const d={units:units.slice(0,10)},a={images:['AAAA']},s={model:'gpt-6.3-astra'};
 assert.deepEqual(inspectBrainRequest('read',d,a,s,{wireBudget:1}).reasons,['wire-bytes']);
 assert.deepEqual(inspectBrainRequest('read',d,a,s,{contextBudget:1}).reasons,['estimated-context']);
 assert.deepEqual(inspectBrainRequest('read',d,a,s,{ledgerBudget:1}).reasons,['coverage-output']);
 assert.equal(inspectBrainRequest('read',d,a,s).fits,true);
});
test('accepted batch candidates are measured once, not twice',async()=>{
 let measurements=0;const groups=await collect(units,{read:async us=>({units:us,images:[]}),fits:()=>{measurements++;return true;}});
 assert.equal(groups.length,1);assert.equal(measurements,units.length);
});
test('sections from one PDF page share an attachment and retain all text',async()=>{
 const sections=[{id:'a',page:1,text:'first'},{id:'b',page:1,text:'second'},{id:'c',page:2,text:'third'}];
 const result=await collect(sections,{read:async us=>({units:us.map(u=>({...u,imageIndex:1})),images:['page-'+us[0].page]}),fits:()=>true});
 assert.deepEqual(result[0].input.images,['page-1','page-2']);
 assert.deepEqual(result[0].input.units.map(u=>[u.text,u.imageIndex]),[['first',1],['second',1],['third',2]]);
 const [,right]=splitPrepared(result[0].input,1);assert.deepEqual(right.images,['page-1','page-2']);
});

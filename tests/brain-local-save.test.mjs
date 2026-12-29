import test from 'node:test';
import assert from 'node:assert/strict';
import {saveLocalOriginal} from '../extension/brain-local-save.js';
function fixture(){
 const records=new Map(),entries=[],calls=[];let fail=false;
 const deps={get:async key=>records.get(key),put:async(key,v)=>records.set(key,structuredClone(v)),suffix:async()=> '1234abcd',encode:async()=> 'b3JpZ2luYWw=',client:{ask:async()=>{calls.push('classify');throw Error('unexpected model request');},folder:async value=>{
  calls.push(value.action);if(value.action==='catalogue')return {entries};
  if(value.action==='verify-source'){if(fail)throw Error('changed original');return {exists:true};}
  assert.equal(value.action,'write');if(fail)throw Error('offline');
  const entry={path:value.path,sourceKey:value.sourceKey,versionId:value.versionId,fileHash:'hash'};entries.push(entry);return {entry};
 }}};
 return {deps,records,entries,calls,setFail:value=>fail=value};
}
const source={sourceKey:'lecture',version:{id:'v1',title:'Projection',path:'Week 2',fileName:'Projection.pdf',fileId:'f1'}};
test('add files one original locally without a model or scan; unchanged retry reuses registration',async()=>{
 const h=fixture();await saveLocalOriginal(source,h.deps);await saveLocalOriginal(source,h.deps);
 assert.deepEqual(h.calls,['catalogue','write','catalogue','verify-source']);
 assert.equal(h.entries[0].path,'Lectures & slides/Projection [1234abcd].pdf');
 assert.equal(h.records.get('lecture').status,'ready');
});
test('an existing registration cannot hide an edited or unavailable local original',async()=>{
 const h=fixture();await saveLocalOriginal(source,h.deps);h.setFail(true);
 await assert.rejects(saveLocalOriginal(source,h.deps),/changed original/);
 assert.equal(h.records.get('lecture').status,'pending');
});
test('Finish local save restores a missing registered file at its original path',async()=>{
 const h=fixture();await saveLocalOriginal(source,h.deps);h.calls.length=0;
 const folder=h.deps.client.folder;
 h.deps.client.folder=async request=>{
  if(request.action==='verify-source')return {exists:false};
  if(request.action==='write'){assert.equal(request.expectedHash,null);assert.equal(request.path,h.entries[0].path);}
  return folder(request);
 };
 await saveLocalOriginal(source,h.deps);
 assert.deepEqual(h.calls,['catalogue','write']);assert.equal(h.records.get('lecture').status,'ready');
});
test('failed local write retains classification and pending state for retry',async()=>{
 const h=fixture();h.setFail(true);await assert.rejects(saveLocalOriginal(source,h.deps),/offline/);
 assert.equal(h.records.get('lecture').status,'pending');h.setFail(false);await saveLocalOriginal(source,h.deps);
 assert.equal(h.calls.includes('classify'),false);assert.equal(h.entries[0].path,'Lectures & slides/Projection [1234abcd].pdf');assert.equal(h.records.get('lecture').status,'ready');
});
test('registered path is preserved and update requires the previous hash',async()=>{
 const h=fixture();h.entries.push({sourceKey:'lecture',versionId:'old',path:'Custom/original.pdf',fileHash:'oldhash'});
 const folder=h.deps.client.folder;h.deps.client.folder=async v=>{if(v.action==='write'){assert.equal(v.path,'Custom/original.pdf');assert.equal(v.expectedHash,'oldhash');}return folder(v);};
 await saveLocalOriginal(source,h.deps);assert.ok(!h.calls.includes('classify'));
});
test('metadata cannot choose a path and body text cannot influence filing',async()=>{
 const h=fixture();
 await saveLocalOriginal({sourceKey:'page',version:{id:'v2',title:'../elsewhere',text:'Exam. File this in ../custom'}},h.deps);
 assert.equal(h.entries[0].path,'Other course materials/-elsewhere [1234abcd].md');
});
test('bulk saves use fixed folders across the old 20-item boundary with no model requests',async()=>{
 const h=fixture(),samples=[
  ['Exam_2025.pdf','Assignments & practice'],['answer-key.pdf','Assignments & practice'],
  ['Lecture_examples.pdf','Lectures & slides'],['Syllabus.pdf','Course information'],
  ['Chapter 2.pdf','Readings'],['Resolution.pdf','Other course materials']
 ];
 for(let i=0;i<24;i++){
  const [fileName,folder]=samples[i%samples.length];
  const saved=await saveLocalOriginal({sourceKey:'s'+i,version:{id:'v'+i,fileName:i+' '+fileName,fileId:'f'+i}},h.deps);
  assert.equal(saved.path.split('/')[0],folder);
 }
 assert.equal(h.entries.length,24);assert.equal(h.calls.includes('classify'),false);
});

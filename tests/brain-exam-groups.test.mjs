import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {relatedExamGroups,relatedExamKey,analyzeExamGroup,analyzeDocumentGroup,restoreGroupedResponses,documentKey,savedEvidenceIds,assessmentAnchors} from '../extension/brain-exam-groups.js';
import {understandDocument} from '../extension/brain-document.js';
const doc=(name,id)=>({metadata:{fileName:name,title:name,sourceKey:id,versionId:id+'v'},units:[{id:id+':p1',page:1,label:'Page 1',text:'Question 1: Divide by w, except w=0. [5 marks]'}],bytes:1000});
const documents=[doc('CGexam2025.pdf','paper'),doc('CGexam2025Sol.pdf','solutions')];
const answer=d=>({sourceKey:d.metadata.sourceKey,entries:[{title:d.metadata.title,content:d.units[0].text,role:'past paper',weeks:[],topics:['Projection'],sources:d.units.map(u=>u.id),generatedExplanation:false}],omitted:'',coverage:d.units.map(u=>({id:u.id,decision:'keep',reason:'Exam requirement.'})),needsReview:[],questionCoverage:assessmentAnchors(d.units).map(a=>({...a,entryIndexes:[0]}))});
const validateKnowledge=(v,units)=>{if(typeof v.omitted!=='string'||!v.entries?.length||v.entries.some(e=>!e.content||e.sources.some(id=>!units.some(u=>u.id===id))))throw Error('Invalid source');return {entries:v.entries,omitted:v.omitted};};
test('mixed text/PDF bundle maps actual attachments and resumes each independently',async()=>{
 const h=setup();h.options.prepare=async d=>d===documents[0]?null:{format:'pdf',data:'JVBERi0='};
 await analyzeDocumentGroup(documents,h.options);
 assert.deepEqual(h.calls[0].data.documents.map(d=>d.fileIndex),[null,1]);
 assert.equal(h.calls[0].a.files.length,1);
 assert.equal([...h.cache.keys()].filter(k=>k.startsWith('document-group-response')).length,1);
 const before=h.calls.length;
 for(const d of documents)await understandDocument({...h.options,...d,read:()=>assert.fail('reread'),whole:()=>assert.fail('reread')});
 assert.equal(h.calls.length,before);
});
test('new grouped raw responses recover members after an interrupted commit',async()=>{
 const h=setup();await analyzeDocumentGroup(documents,h.options);
 const raw=[...h.cache.entries()].find(([k])=>k.startsWith('document-group-response'));
 for(const key of [...h.cache.keys()])if(!key.startsWith('document-group-response'))h.cache.delete(key);
 await restoreGroupedResponses(documents,[{id:raw[0].slice('document-group-response'.length),value:raw[1]}],{...h.options,policy:'related-documents-v1'});
 for(const d of documents)assert.ok(await h.options.get('document',await documentKey(h.options.hash,d,'assessment',null)));
 assert.equal(h.calls.length,1);
});
function setup(){const cache=new Map(),calls=[];return {cache,calls,options:{mode:'assessment',examMap:null,hash:async v=>createHash('sha256').update(JSON.stringify(v)).digest('hex'),get:async(t,k)=>structuredClone(cache.get(t+k)),put:async(t,k,v)=>cache.set(t+k,structuredClone(v)),ask:async(p,data,a)=>{calls.push({p,data,a});return {documents:documents.map(answer)};},fits:()=>true,prepare:async d=>({format:'pdf',filename:d.metadata.fileName,data:'JVBERi0='}),validateKnowledge}};}
test('grouping separates years, exam/resit families and uncertain titles',()=>{
 const input=[...documents,doc('CGresit2025.pdf','r'),doc('CGresit2025Sol.pdf','rs'),doc('CGexam2024.pdf','old'),doc('ModelAnswers.pdf','unknown'),doc('Lecture2025.pdf','lecture')];
 assert.deepEqual(relatedExamGroups(input).map(g=>g.map(d=>d.metadata.sourceKey)),[['paper','solutions'],['r','rs']]);
 assert.equal(relatedExamKey(doc('Exam2024-2025.pdf','ambiguous')),null);
});
test('group size obeys five files and combined PDF size limit',()=>{
 const ds=Array.from({length:12},(_,i)=>doc(`CGexam2025Sol${i}.pdf`,String(i)));
 assert.deepEqual(relatedExamGroups(ds).map(g=>g.length),[5,5,2]);ds.forEach(d=>d.bytes=24000000);assert.ok(relatedExamGroups(ds).every(g=>g.length===2));
});
test('one request preserves separate source coverage, equation exception and marks; individual resume uses caches',async()=>{
 const h=setup();assert.equal(await analyzeExamGroup(documents,h.options),true);assert.equal(h.calls.length,1);assert.equal(h.calls[0].a.files.length,2);
 for(const d of documents){const value=await understandDocument({...h.options,...d,legacy:[],read:()=>assert.fail('must not reread'),whole:()=>assert.fail('must not reopen')});assert.match(value.entries[0].content,/w=0/);assert.match(value.entries[0].content,/5 marks/);assert.deepEqual(value.entries[0].sources,d.units.map(u=>u.id));assert.deepEqual(value.questionCoverage,[{label:'question 1',unitId:d.metadata.sourceKey+':p1',entryIndexes:[0]}]);}
 assert.equal(h.calls.length,1);
});
test('missing or invalid group member retains other documents without claiming missing content',async()=>{
 for(const mutation of [r=>r.documents.pop(),r=>r.documents[0].entries[0].sources=['solutions:p1']]){
  const h=setup();h.options.ask=async()=>{const r={documents:documents.map(answer)};mutation(r);return r;};
  assert.equal(await analyzeExamGroup(documents,h.options),true);
  const records=[...h.cache.entries()].filter(([k])=>k.startsWith('document')&&!k.startsWith('document-seed'));
  assert.equal(records.length,1);assert.equal([...h.cache.keys()].filter(k=>k.startsWith('exam-group-response')).length,1);
 }
});
test('unresolved question mapping stops while retaining the valid companion',async()=>{
 const h=setup();h.options.ask=async(_p,data)=>{
  if(data.stage==='Question mapping repair')return {questionCoverage:[]};
  return {documents:documents.map((d,i)=>({...answer(d),questionCoverage:i?answer(d).questionCoverage:[]}))};
 };
 await assert.rejects(analyzeExamGroup(documents,h.options),{code:'BRAIN_QUESTION_MAPPING'});
 assert.equal(await h.options.get('document',await documentKey(h.options.hash,documents[0],'assessment',null)),undefined);
 assert.ok(await h.options.get('document',await documentKey(h.options.hash,documents[1],'assessment',null)));
});
test('Pause after model completion saves all members and resume requires no model call',async()=>{
 const h=setup(),controller=new AbortController();h.options.signal=controller.signal;h.options.ask=async()=>{controller.abort();return {documents:documents.map(answer)};};
 await assert.rejects(analyzeExamGroup(documents,h.options),{name:'AbortError'});
 for(const d of documents)assert.ok(await h.options.get('document',await documentKey(h.options.hash,d,'assessment',null)));
});
test('unresolved group member becomes a review seed, not a completed document',async()=>{
 const h=setup();h.options.ask=async()=>({documents:documents.map((d,i)=>({...answer(d),needsReview:i?[]:[d.units[0].id]}))});assert.equal(await analyzeExamGroup(documents,h.options),true);
 const key=await documentKey(h.options.hash,documents[0],'assessment',null);assert.ok(await h.options.get('document-seed',key));assert.equal(await h.options.get('document',key),undefined);
});
test('oversize group avoids model call and account failures do not retry individually',async()=>{
 const h=setup();h.options.fits=()=>false;assert.equal(await analyzeExamGroup(documents,h.options),false);assert.equal(h.calls.length,0);
 h.options.fits=()=>true;h.options.ask=async()=>{throw Error('Allowance unavailable');};await assert.rejects(analyzeExamGroup(documents,h.options),/Allowance/);
});
test('saved evidence detection protects raw, nested review and completed reading caches',()=>{
 assert.deepEqual([...savedEvidenceIds([{documents:[answer(documents[0])]}, {draft:{reviews:[answer(documents[1])]}}])].sort(),['paper:p1','solutions:p1']);
});

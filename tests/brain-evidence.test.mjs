import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {understandDocument} from '../extension/brain-document.js';
const hash=async x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const units=[{id:'p1',page:1,label:'Page 1',text:'A direction has w=0. Never divide it by w.'}];
const answer={entries:[{title:'Directions',content:units[0].text,role:'lecture',weeks:[],topics:['Coordinates'],sources:['p1'],generatedExplanation:false}],omitted:'',coverage:[{id:'p1',decision:'keep',reason:'Equation and exception'}],needsReview:[]};
const validateKnowledge=v=>({entries:v.entries,omitted:v.omitted});
function setup(){const cache=new Map();return {units,metadata:{sourceKey:'s',versionId:'v',title:'Coordinates'},mode:'evidence',hash,validateKnowledge,get:async(t,k)=>cache.get(t+k),put:async(t,k,v)=>cache.set(t+k,v),whole:async()=>({files:[{filename:'a.pdf',data:'AA=='}]}),read:async us=>({units:us,images:[]})};}
test('factual reading omits assessment context and duplicated PDF text, retains page IDs',async()=>{
 const options=setup();let payload;
 const result=await understandDocument({...options,examMap:{irrelevant:'x'.repeat(5000)},ask:async(p,d)=>{payload=d;return answer;}});
 assert.equal(payload.examMap,undefined);assert.equal(payload.units[0].text,undefined);assert.equal(payload.units[0].id,'p1');assert.equal(payload.units[0].page,1);assert.equal(result.entries[0].content,units[0].text);
});
test('changing exam map does not reread factual evidence',async()=>{
 const options=setup();let calls=0;const ask=async()=>{calls++;return answer;};
 await understandDocument({...options,examMap:{a:1},ask});await understandDocument({...options,examMap:{b:2},ask});assert.equal(calls,1);
});
test('text-only originals retain complete text',async()=>{
 const options=setup();let payload;
 await understandDocument({...options,units:[{...units[0],page:null}],whole:async()=>null,ask:async(p,d)=>{payload=d;return answer;}});
 assert.equal(payload.units[0].text,units[0].text);
});
test('factual split readings retain exact detail without paying for summary rewrites',async()=>{
 const options=setup(),us=Array.from({length:6},(_,i)=>({id:'p'+i,page:i+1,label:'Page '+(i+1),text:'Distinct exception '+i}));let requests=0;
 const result=await understandDocument({...options,units:us,whole:async()=>null,fits:(p,d)=>!d.units||d.units.length<=2,ask:async(p,d)=>{
  requests++;assert.ok(d.units,'No model rewrite of already-read evidence');return {entries:d.units.map(u=>({title:u.label,content:u.text,role:'lecture',weeks:[],topics:['Exceptions'],sources:[u.id],generatedExplanation:false})),omitted:'',coverage:d.units.map(u=>({id:u.id,decision:'keep',reason:'Distinct detail'})),needsReview:[]};
 }});
 assert.equal(requests,3);assert.deepEqual(result.evidenceEntries.map(e=>e.content),us.map(u=>u.text));
});
test('PDF units sharing a physical page retain text to disambiguate citation offsets',async()=>{
 const {attachedUnits}=await import('../extension/brain-evidence-policy.js');
 const input=[{id:'a',page:1,offset:0,text:'First section'},{id:'b',page:1,offset:18000,text:'Later section'},{id:'c',page:2,offset:0,text:'Whole page'}];
 const output=attachedUnits(input);assert.equal(output[0].text,'First section');assert.equal(output[1].text,'Later section');assert.equal(output[2].text,undefined);
});
test('legacy cached summaries retain detailed reading evidence without new model calls',async()=>{
 const options=setup();let calls=0;const ask=async()=>{calls++;return {...answer,entries:[{...answer.entries[0],content:'Coordinate summary.'}]};};
 await understandDocument({...options,mode:'study',examMap:{old:true},ask});
 const result=await understandDocument({...options,mode:'study',examMap:{old:true},ask,retainedReadings:[answer]});
 assert.equal(calls,1);assert.ok(result.evidenceEntries.some(e=>e.content.includes('Never divide')));assert.ok(result.evidenceEntries.some(e=>e.content==='Coordinate summary.'));
});
test('retained notes prefer explicit corrections and flag unresolved competing versions',async()=>{
 const {retainDocumentDetails}=await import('../extension/brain-document.js');
 const old={...answer.entries[0],id:'note',content:'Divide directions by w.'};
 const corrected={...old,content:'A direction has w=0. Never divide it by w.',verification:'corrected against original'};
 const result=retainDocumentDetails({...answer,entries:[corrected]},[{entries:[old]}],units,validateKnowledge);
 assert.deepEqual(result.evidenceEntries.map(e=>e.content),[corrected.content]);
 assert.equal(result.noteHistory[0].content,old.content);
 const conflicting=retainDocumentDetails({...answer,entries:[{...corrected,id:'review'}]},[{entries:[old]}],units,validateKnowledge);
 assert.deepEqual(conflicting.unresolvedEvidence,['p1']);
 assert.equal(conflicting.noteConflicts.length,1);
});

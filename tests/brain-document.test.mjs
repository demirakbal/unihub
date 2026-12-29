import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {understandDocument,validateDocument,documentGroups} from '../extension/brain-document.js';
import {sectionBatches} from '../extension/brain-batching.js';
const units=Array.from({length:150},(_,i)=>({id:'p'+(i+1),page:i+1,label:'Page '+(i+1),text:i===0?'Define homogeneous coordinates':i===74?'Exam: show perspective division; worth 5 marks':i===149?'Exception: w=0 is a direction, never divide by zero':'Supporting explanation '+i}));
const validateKnowledge=(v,us)=>{assert.ok(Array.isArray(v.entries));for(const e of v.entries){assert.ok(e.content);assert.ok(e.sources.every(id=>us.some(u=>u.id===id)));}return {entries:v.entries,omitted:v.omitted};};
const output=us=>({entries:[{title:'Projection and directions',content:us.map(u=>u.text).join('\n'),role:'lecture',weeks:[],topics:['Projection'],sources:us.map(u=>u.id),generatedExplanation:false}],omitted:'',coverage:us.map(u=>({id:u.id,decision:'keep',reason:'Distinct source evidence.'})),needsReview:[]});
const modelOutput=data=>data.evidence?{groups:[{title:'Projection and directions',summary:data.evidence.map(e=>e.content).join('\n'),evidenceIds:data.evidence.map(e=>e.evidenceId)}],needsReview:[]}:output(data.units||units);
function harness(extra={}){const cache=new Map(),calls=[],hash=async x=>createHash('sha256').update(JSON.stringify(x)).digest('hex');return {cache,calls,options:{units,metadata:{sourceKey:'lecture',versionId:'v1'},examMap:null,mode:'study',hash,get:async(t,k)=>structuredClone(cache.get(t+k)),put:async(t,k,v)=>cache.set(t+k,structuredClone(v)),read:async group=>({units:group}),validateKnowledge,ask:async(prompt,payload)=>{calls.push(payload);return modelOutput(payload);},...extra}};}
test('whole document uses one request vs five section requests; all 150 source units and distant exam facts retained',async()=>{const h=harness({whole:async()=>({files:[{format:'pdf',data:'fixture'}]})}),result=await understandDocument(h.options);assert.equal(h.calls.length,1);assert.equal(sectionBatches(units.map(u=>({chunk:{units:[u]}}))).length,5);assert.equal(result.coverage.length,150);for(const fact of ['homogeneous','5 marks','w=0'])assert.match(result.entries[0].content,new RegExp(fact));await understandDocument(h.options);assert.equal(h.calls.length,1);});
test('interrupted readings resume from durable cache, then reconcile across all pages',async()=>{const h=harness({fits:(_p,d)=>d.units.length<=32});let n=0;h.options.ask=async(p,data)=>{n++;if(n===3)throw Error('Connection interrupted');return modelOutput(data);};await assert.rejects(understandDocument(h.options),/interrupted/);assert.equal([...h.cache.keys()].filter(k=>k.startsWith('document-reading')&&!k.startsWith('document-reading-manifest')).length,2);const before=n;const result=await understandDocument(h.options);assert.equal(n-before,4);assert.equal(result.coverage.length,150);assert.match(result.entries[0].content,/w=0/);});
test('legacy saved notes are reused, old omissions reread, and legacy values remain byte-identical',async()=>{const legacy=[output(units.slice(0,32)),{entries:[],omitted:'Previously omitted'}],before=JSON.stringify(legacy),h=harness({legacy});const reads=[];h.options.read=async group=>{reads.push(...group.map(u=>u.id));return {units:group};};await understandDocument(h.options);assert.ok(!reads.includes('p1'));assert.ok(reads.includes('p150'));assert.equal(JSON.stringify(legacy),before);});
test('missing coverage, unsupported citations and unresolved reviews cannot be published',()=>{const good=output(units);assert.throws(()=>validateDocument({...good,coverage:good.coverage.slice(1)},units,validateKnowledge));assert.throws(()=>validateDocument({...good,needsReview:['p75']},units,validateKnowledge));assert.throws(()=>validateDocument({...good,coverage:good.coverage.map((c,i)=>i?c:{...c,id:'invented'})},units,validateKnowledge));});
test('context changes invalidate document results; unchanged contexts reuse them',async()=>{const h=harness({whole:async()=>({files:[{format:"pdf",data:"AAAA"}]})});await understandDocument(h.options);await understandDocument({...h.options,examMap:{topics:['new syllabus']}});assert.equal(h.calls.length,2);});
test('natural heading groups cover every input exactly once',()=>{const groups=documentGroups(units);assert.deepEqual(groups.flat().map(u=>u.id),units.map(u=>u.id));});

test('coverage audit preserves gaps and rejects invented knowledge references',async()=>{
 const {auditExamCoverage}=await import('../extension/brain-coverage.js');
 const examMap={topics:[{id:'projection',skills:['divide by w','handle w=0']}]},entries=[{id:'e1',title:'Projection',content:'Divide by w for positions.',sourceKey:'lecture',locations:[]}];
 const value=await auditExamCoverage({ask:async()=>({requirements:[{topicId:'projection',status:'partial',entryIds:['e1'],reason:'The w=0 exception is missing.'}]})},examMap,entries,[]);
 assert.equal(value.requirements[0].status,'partial');
 await assert.rejects(auditExamCoverage({ask:async()=>({requirements:[{topicId:'projection',status:'covered',entryIds:['invented'],reason:'Everything covered'}]})},examMap,entries,[]),/Invalid/);
});
test('an unresolved intermediate review cannot disappear during reconciliation',async()=>{
 const h=harness();let calls=0;h.options.ask=async(p,data)=>{calls++;const r=modelOutput(data);if(data.units&&calls===1)r.needsReview=['p1'];return r;};
 const seen=[];h.options.read=async group=>{seen.push(group.map(u=>u.id));return {units:group};};
 await understandDocument(h.options);assert.equal(seen.filter(ids=>ids.includes('p1')).length,2);
});

test('a partial reading can request a later page from the document outline',async()=>{
 const h=harness();const readIds=[];let first=true;
 h.options.read=async group=>{readIds.push(group.map(u=>u.id));return {units:group};};
 h.options.ask=async(p,data)=>{const r=modelOutput(data);if(data.units&&first){first=false;r.needsReview=['p150'];}return r;};
 const result=await understandDocument(h.options);assert.equal(result.coverage.length,150);assert.equal(readIds.filter(ids=>ids.includes('p150')).length,2);
});
test('a missing review field is repaired without rereading the complete document',async()=>{
 const h=harness({whole:async()=>({files:[{format:"pdf",data:"AAAA"}]})});let reads=0,repairs=0;
 h.options.ask=async(p,data)=>{if(p.startsWith('Repair only')){repairs++;return {needsReview:[]};}reads++;const r=output(units);delete r.needsReview;return r;};
 await understandDocument(h.options);assert.equal(reads,1);assert.equal(repairs,1);
});

test('failed reference repair resumes from saved response without another full reading',async()=>{
 const h=harness({whole:async()=>({files:[{format:"pdf",data:"AAAA"}]})});let reads=0,repairs=0;
 h.options.ask=async(p,data)=>{if(p.startsWith('Repair only')){repairs++;return repairs===1?{needsReview:[]}:{needsReview:['p150']};}reads++;return {...modelOutput(data),needsReview:reads===1?['page 150']:[]};};
 await assert.rejects(understandDocument(h.options),/could not be repaired/);assert.equal(reads,1);
 await understandDocument(h.options);assert.equal(reads,3);assert.equal(repairs,2); // Only targeted review and reconciliation are new.
});
test('review scope does not permit invented IDs or out-of-scope knowledge citations',()=>{
 assert.throws(()=>validateDocument({...output(units.slice(0,1)),needsReview:['invented']},units.slice(0,1),validateKnowledge,{allowReview:true,reviewUnits:units}),/unknown document/);
 assert.throws(()=>validateDocument(output(units),units.slice(0,1),validateKnowledge,{allowReview:true,reviewUnits:units}));
});

test('32 requested pages are reviewed together without sending the full draft or rewriting coverage',async()=>{
 const us=units.slice(0,32),h=harness({units:us,whole:async()=>({files:[{format:"pdf",data:"AAAA"}]})});let calls=0,reviews=0;
 h.options.ask=async(prompt,data)=>{calls++;if(data.evidence)return modelOutput(data);const r=output(data.units);if(prompt.includes('TARGETED ORIGINAL REVIEW')){reviews++;assert.equal(data.documentDraft,undefined);assert.equal(data.units.length,32);}else r.needsReview=us.map(u=>u.id);return r;};
 const result=await understandDocument(h.options);assert.equal(reviews,1);assert.equal(calls,3);assert.equal(result.coverage.length,32);assert.deepEqual(result.needsReview,[]);
});
test('a reviewed but unresolved original is not reread or silently cleared, including on resume',async()=>{
 const us=units.slice(0,2),h=harness({units:us,whole:async()=>({files:[{format:"pdf",data:"AAAA"}]})});let reviews=0,calls=0;
 h.options.ask=async(prompt,data)=>{calls++;if(data.evidence)return modelOutput(data);if(prompt.includes('TARGETED ORIGINAL REVIEW'))reviews++;return {...output(data.units),needsReview:['p1']};};
 await assert.rejects(understandDocument(h.options),{code:'BRAIN_UNRESOLVED_EVIDENCE'});assert.equal(reviews,1);const before=calls;
 await assert.rejects(understandDocument(h.options),{code:'BRAIN_UNRESOLVED_EVIDENCE'});assert.equal(calls,before);
});
test('paused review resumes from saved batches without rereading them',async()=>{
 const us=units.slice(0,64),h=harness({units:us,whole:async()=>({files:[{format:"pdf",data:"AAAA"}]}),fits:(_p,d,a)=>a?.files?.length||d.units.length<=32});let reviews=0,fail=true;const readIds=[];
 h.options.read=async group=>{readIds.push(group.map(u=>u.id));return {units:group};};
 h.options.ask=async(prompt,data)=>{if(data.evidence)return modelOutput(data);const r=output(data.units);if(prompt.includes('TARGETED ORIGINAL REVIEW')){reviews++;if(reviews===2&&fail)throw Error('Paused fixture');}else r.needsReview=us.map(u=>u.id);return r;};
 await assert.rejects(understandDocument(h.options),/Paused fixture/);fail=false;const result=await understandDocument(h.options);
 assert.equal(readIds.filter(ids=>ids.includes('p1')).length,1);assert.equal(reviews,3);assert.equal(result.coverage.length,64);
});
test('completed old eight-page reviews are reused byte-for-byte by the new review workflow',async()=>{
 const us=units.slice(0,40),h=harness({units:us,whole:async()=>({files:[{format:"pdf",data:"AAAA"}]})});const draft={...output(us),needsReview:us.map(u=>u.id)};
 const key=await h.options.hash(['document-first-v1','review-v1',h.options.metadata,h.options.mode,null,us.slice(0,8),draft]);
 await h.options.put('document-review',key,output(us.slice(0,8)));const before=JSON.stringify(h.cache.get('document-review'+key));
 const readIds=[];h.options.read=async group=>{readIds.push(...group.map(u=>u.id));return {units:group};};
 h.options.ask=async(prompt,data)=>data.evidence?modelOutput(data):prompt.includes('TARGETED ORIGINAL REVIEW')?output(data.units):draft;
 const result=await understandDocument(h.options);assert.equal(readIds.includes('p1'),false);assert.equal(readIds.length,32);assert.equal(result.coverage.length,40);assert.equal(JSON.stringify(h.cache.get('document-review'+key)),before);
});

test('adaptive reading reuses old 32-unit checkpoint and packs remaining small units together',async()=>{
 const h=harness();const group=units.slice(0,32),key=await h.options.hash(['document-first-v1','reading',h.options.metadata,h.options.mode,null,group]);
 await h.options.put('document-reading',key,output(group));const before=JSON.stringify(h.cache.get('document-reading'+key));let requested=[];
 h.options.ask=async(_p,data)=>{if(data.units)requested.push(data.units.map(u=>u.id));return modelOutput(data);};
 const result=await understandDocument(h.options);
 assert.equal(requested.length,1);assert.equal(requested[0].length,118);assert.equal(requested[0].includes('p1'),false);assert.equal(result.coverage.length,150);
 assert.equal(JSON.stringify(h.cache.get('document-reading'+key)),before);
});
test('provider size rejection splits prepared images without rendering them again or losing units',async()=>{
 const us=units.slice(0,60),h=harness({units:us});let renders=0,requests=0;
 h.options.read=async group=>{renders+=group.length;return {units:group.map((u,i)=>({...u,imageIndex:i+1})),images:group.map(()=> 'AAAA')};};
 h.options.ask=async(_p,data)=>{if(data.units){requests++;if(data.units.length>30){const e=Error('Synthetic provider limit');e.status=413;throw e;}}return modelOutput(data);};
 const result=await understandDocument(h.options);assert.equal(renders,60);assert.equal(requests,3);assert.equal(result.coverage.length,60);
});

// A question reference may never point at another page's generic entry.
test('document question evidence rejects fabricated units and invalid entry associations',()=>{
 const good=output(units.slice(0,2));
 for(const q of [{label:'question 1',unitId:'invented',entryIndexes:[0]},{label:'question 1',unitId:'p1',entryIndexes:[99]},{label:'question 1',unitId:'p1',entryIndexes:[]}]){
  assert.throws(()=>validateDocument({...good,questionCoverage:[q]},units.slice(0,2),validateKnowledge),/question evidence/);
 }
});

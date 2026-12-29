import test from 'node:test';
import assert from 'node:assert/strict';
import {planVerification,applyVerification,verifyOriginals} from '../extension/brain-verification.js';
import {topicPackets,validateConnections,currentConnections} from '../extension/brain-course-layer.js';
const entries=[{id:'a',title:'Directions',content:'Divide every vector by w.',topics:['Coordinates'],sources:['p1'],sourceKey:'s',versionId:'v',sourcePath:'slides',locations:[{id:'p1',page:1}],role:'lecture',weeks:[]},{id:'b',title:'Rare detail',content:'Preserve a rare exception.',topics:['Coordinates'],sources:['p2'],sourceKey:'s',versionId:'v',sourcePath:'slides',locations:[{id:'p2',page:2}],role:'lecture',weeks:[]}];
const units=[{id:'p1',page:1,text:'For directions w=0; never divide by zero.'},{id:'p2',page:2,text:'Rare exception.'},{id:'p3',page:3,text:'A missing example.'}];
test('verification reads complete source scope of selected entries and samples omitted material',()=>{
 const p=planVerification(entries,units);assert.ok(p.units.length);for(const e of p.entries)assert.ok(e.sources.every(id=>p.units.some(u=>u.id===id)));assert.ok(p.units.some(u=>u.id==='p3'));
});
test('verified corrections preserve citations and untouched detail',()=>{
 const plan={entries:[entries[0]],units:[units[0]]};
 const value={checks:[{unitId:'p1',status:'corrected',reason:'Direction exception omitted'}],corrections:[{entryId:'a',content:'Only divide points with nonzero w. Directions have w=0.'}],additions:[]};
 const result=applyVerification(value,plan,entries);assert.match(result.entries[0].content,/Directions have w=0/);assert.deepEqual(result.entries[0].sources,['p1']);assert.deepEqual(result.entries[1],entries[1]);
 assert.throws(()=>applyVerification({...value,corrections:[{entryId:'b',content:'Changed without original'}]},plan,entries));
 assert.throws(()=>applyVerification({...value,checks:[]},plan,entries));
});
test('unreadable originals cannot be marked successfully verified',()=>{
 const p={entries:[entries[0]],units:[units[0]]};
 assert.throws(()=>applyVerification({checks:[{unitId:'p1',status:'unreadable',reason:'Blurred equation'}],corrections:[],additions:[]},p,entries),/unreadable|unresolved/i);
});
test('topic packets retain every entry exactly once without clipping content',()=>{
 const packets=topicPackets(entries,500);assert.deepEqual(packets.flatMap(p=>p.entries.map(e=>e.id)).sort(),['a','b']);assert.equal(packets.flatMap(p=>p.entries).find(e=>e.id==='b').content,'Preserve a rare exception.');
});
test('course connections reject invented references and disappear when a source changes',()=>{
 assert.throws(()=>validateConnections({summary:'x',connections:[{text:'invented',entryIds:['missing']}],openQuestions:[]},entries));
 const layer={cards:[{summary:'Coordinates',entryIds:['a','b'],connections:[{text:'Exception connects the two',entryIds:['a','b']}]}],global:[]};
 const versions=[{sourceKey:'s',id:'new-v',path:'slides'}];assert.deepEqual(currentConnections(layer,entries,versions,'Coordinates'),[]);
});

test('coverage checks search unmatched originals before declaring a gap',async()=>{
 const {auditExamCoverage}=await import('../extension/brain-coverage.js');
 const all=Array.from({length:20},(_,i)=>({id:'e'+i,title:i===19?'Unusual name':'Projection',content:i===19?'The required rare exception.':'Projection background.',sourceKey:'s'+i,locations:[]}));
 let sawFallback=false,firstCount;
 const client={ask:async(p,d)=>{firstCount ??= d.entries.length;if(d.entries.some(e=>e.id==='e19'))sawFallback=true;return {requirements:d.topics.map(t=>({topicId:t.id,status:d.entries.some(e=>e.id==='e19')?'covered':'gap',entryIds:d.entries.some(e=>e.id==='e19')?['e19']:[],reason:'Compared original-backed evidence'}))};}};
 const result=await auditExamCoverage(client,{topics:[{id:'t',title:'Projection',skills:['rare exception']}]},all,[]);
 assert.ok(firstCount<20);assert.ok(sawFallback);assert.equal(result.requirements[0].status,'covered');assert.ok(result.requirements[0].entryIds.includes('e19'));
});

test('tutor can retrieve a complete long note and refuses stale versions',async()=>{
 const {readCurrentNote}=await import('../extension/brain-course-layer.js');
 const note={...entries[0],content:'Important detail. '.repeat(600)};
 const build={entries:[note]};const index={documents:new Map([['v',{version:{id:'v',sourceKey:'s',path:'slides'}}]])};
 const tool=async(name,args)=>readCurrentNote(build,index,args.entryId);
 const result=await tool('read_brain_note',{entryId:'a'});assert.equal(result.content,note.content);assert.equal(result.documentId,'v');assert.equal(result.originalLocations[0].page,1);
 index.documents.get('v').version.id='changed';await assert.rejects(tool('read_brain_note',{entryId:'a'}),/current|changed/i);
});

test('verification saves a raw response before pause and reuses it on resume',async()=>{
 const cache=new Map(),controller=new AbortController();let calls=0,reads=0;
 const options={entries,units,metadata:{versionId:'v'},hash:async()=> 'check',get:async(t,k)=>cache.get(t+k),put:async(t,k,v)=>{cache.set(t+k,v);controller.abort();},read:async us=>{reads++;return {units:us,images:[]};},ask:async(p,d)=>{calls++;return {checks:d.units.map(u=>({unitId:u.id,status:'verified',reason:'Matches original'})),corrections:[],additions:[]};},signal:controller.signal};
 await assert.rejects(verifyOriginals(options));
 const result=await verifyOriginals({...options,signal:undefined});assert.ok(result.checks.length);assert.equal(calls,1);assert.equal(reads,1);
});
test('provider usage deduplicates resumed receipts and does not count reasoning twice',async()=>{
 const {summarizeBrainUsage}=await import('../extension/brain-usage.js');
 const request={stage:'reading',status:'completed',transportTiming:{jobId:'one'},providerUsage:{inputTokens:100,outputTokens:30,reasoningTokens:20},durationMs:1000};
 const report=summarizeBrainUsage([request,request,{stage:'coverage',status:'completed',transportTiming:{jobId:'two'},providerUsage:{inputTokens:50,outputTokens:10,reasoningTokens:5},durationMs:500}]);
 assert.equal(report.inputTokens,150);assert.equal(report.outputTokens,40);assert.equal(report.reasoningTokens,25);assert.equal(report.totalTokens,190);assert.equal(report.requests,2);
});
test('ordinary verification sample remains distinct when the riskiest note is last',()=>{
 const risky=[{...entries[0],content:'Ordinary supporting fact.'},{...entries[1],content:'An uncertain equation',uncertainOriginals:['p2']}];
 const p=planVerification(risky,units);assert.equal(p.entries.length,2);assert.deepEqual(new Set(p.entries.map(e=>e.id)),new Set(['a','b']));
});
test('uncertain coverage decisions remain explicit in derived note evidence',async()=>{
 const {uncertainOriginalIds}=await import('../extension/brain-evidence-policy.js');
 assert.deepEqual(uncertainOriginalIds({coverage:[{id:'p1',decision:'uncertain'},{id:'p2',decision:'keep'}],unresolvedEvidence:['p3']}),['p3','p1']);
});
test('malformed saved check can repair on resume without discarding the raw response',async()=>{
 const cache=new Map();let calls=0;const plan=planVerification(entries,units);
 const options={entries,units,metadata:{versionId:'v'},hash:async()=> 'repair-check',get:async(t,k)=>cache.get(t+k),put:async(t,k,v)=>cache.set(t+k,v),read:async us=>({units:us,images:[]}),ask:async(p,d)=>{calls++;return {checks:d.units.map(u=>({unitId:u.id,status:calls===1?'corrected':'verified',reason:'Check'})),corrections:[],additions:[]};}};
 await assert.rejects(verifyOriginals(options),/no supported correction/);const result=await verifyOriginals(options);assert.equal(calls,2);assert.equal(result.checks.length,plan.units.length);assert.ok([...cache.keys()].some(k=>k.includes('invalid')));
});
test('addition failures distinguish metadata from unsupported evidence',()=>{
 const plan={entries:[],units:[units[0]]},addition={title:'Exception',content:'Directions have w=0.',role:'lecture',weeks:[],topics:[],sources:['p1']};
 const value={checks:[{unitId:'p1',status:'corrected',reason:'Missing detail'}],corrections:[],additions:[addition]};
 assert.equal(applyVerification(value,plan,[]).additions.length,1);
 assert.throws(()=>applyVerification({...value,additions:[{...addition,role:'concept'}]},plan,[]),/addition 1: role/);
 assert.throws(()=>applyVerification({...value,additions:[{...addition,sources:['invented']}]},plan,[]),/addition 1: sources/);
});
test('explicit resume retries unreadable evidence while retaining failed checks',async()=>{
 const cache=new Map();let calls=0,reads=0;
 const options={entries,units,metadata:{versionId:'v'},hash:async()=> 'unreadable-resume',get:async(t,k)=>cache.get(t+k),put:async(t,k,v)=>cache.set(t+k,v),read:async us=>{reads++;return {units:us,images:[]};},ask:async(p,d)=>{calls++;return {checks:d.units.map(u=>({unitId:u.id,status:calls<3?'unreadable':'verified',reason:calls<3?'Equation blurred':'Original readable'})),corrections:[],additions:[]};}};
 await assert.rejects(verifyOriginals(options),/Equation blurred/);
 await assert.rejects(verifyOriginals(options),/Equation blurred/);
 assert.equal(calls,2);assert.equal(reads,2);
 const result=await verifyOriginals(options);
 assert.equal(calls,3);assert.equal(reads,3);assert.ok(result.checks.every(c=>c.status==='verified'));
 assert.ok([...cache.keys()].some(k=>k.includes('invalid')));
});
test('verification distinguishes sample scope from unreadable originals and can qualify unsupported claims',async()=>{
 const scoped=[{...entries[0],content:'The overview lists shadows. Rotation is bonus. The document has no rubric.'}];
 const result=await verifyOriginals({entries:scoped,units,metadata:{versionId:'v'},hash:async()=> 'scope-check',get:async()=>undefined,put:async()=>{},read:async us=>({units:us,images:[]}),ask:async(p,d)=>{
  assert.match(p,/Reserve unreadable for/);assert.match(p,/qualify/);
  assert.equal(d.evidenceScope.totalUnits,3);assert.equal(d.evidenceScope.suppliedUnits,2);assert.equal(d.evidenceScope.completeDocument,false);
  return {checks:d.units.map(u=>({unitId:u.id,status:u.id==='p1'?'corrected':'verified',reason:'Readable sample; whole-document claims not established'})),corrections:[{entryId:'a',content:'The overview lists shadows. Whether rotation is bonus and whether a rubric exists elsewhere are not established by these cited pages.'}],additions:[]};
 }});
 assert.match(result.entries[0].content,/not established/);assert.deepEqual(result.entries[0].sources,['p1']);
});

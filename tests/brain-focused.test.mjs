import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
globalThis.self=globalThis;
globalThis.DOMMatrix??=class{};
const {focusCourse}=await import('../extension/brain-focus.js');
const {indexBrain}=await import('../extension/tutor-brain.js');
const {coreSnapshot,CORE_LIMIT}=await import('../extension/brain-builder.js');
const {studyPlan,rateTopic}=await import('../extension/brain-map.js');
const {citedVersion,brainStatus}=await import('../extension/brain-view.js');
const {sourceScope,scopeAnswer,scopedItems}=await import('../extension/tutor-scope.js');
const {createCourseTools}=await import('../extension/tutor-course-tools.js');
const courseKey='123';
function material(id='v1'){
 const segments=Array.from({length:25},(_,i)=>({page:i+1,label:'Page '+(i+1),text:'Example subject '+i+'. This is the original text for a sufficiently detailed readable lecture page. '.repeat(9)}));
 return {courseKey,sourceKey:'source',versions:[{id,title:'Reference.pdf',fileId:id,extraction:{segments}}]};
}
function answer(_,data){
 return {rows:data.groups.map(({key,excerpts:[p]})=>({key,notes:[{topic:'Topic '+p.page,pageId:p.pageId,quote:p.imageIndex?'':p.text.slice(0,20),summary:'Evidence from this page',assessment:'past'}]}))};
}
async function run(item,cache,opts={}){
 const items=[item],index=await indexBrain(items,courseKey,{preferVisual:true});
 return focusCourse({items,index,settings:{model:'fixture'},read:k=>cache.get(k),save:(k,v)=>cache.set(k,v),ask:answer,...opts});
}
test('focused excerpts, unchanged version, one changed page and model invalidation',async()=>{
 const item=material(),cache=new Map();
 const cold=await run(item,cache);
 assert.equal(cold.stats.pages,25);assert.equal(cold.stats.sampled,9);assert.equal(cold.stats.requests,1);
 assert.equal(cold.entries.length,3);assert.equal(cold.gaps.length,0);
 const warm=await run(item,cache,{ask:assert.fail});assert.equal(warm.stats.reused,3);
 const edited=material('v2');edited.versions[0].extraction.segments[14].text+=' edited';
 const update=await run(edited,cache);assert.equal(update.stats.reused,2);assert.equal(update.stats.requests,1);
 assert.ok(update.entries.every(e=>e.versionId==='v2'));
 assert.equal((await run(edited,cache,{settings:{model:'other'}})).stats.reused,0);
});
test('visual page read once per version and only rendered when needed',async()=>{
 const item=material('viz');item.versions[0].extraction.segments[4].text='';
 const cache=new Map(),pages=[];
 const raw=await run(item,cache,{visual:async(_,page)=>{pages.push(page);return 'fixture';}});
 assert.deepEqual(pages,[5]);assert.ok(raw.entries.some(e=>e.locations[0].visual&&e.locations[0].page===5));
 await run(item,cache,{ask:assert.fail,visual:assert.fail});
 const missing=await run(item,new Map(),{visual:async()=>{throw Error('Missing image');}});
 assert.equal(missing.gaps[0].page,5);
});
test('bad quotes, bad page IDs, unreadable sources and missing assessment block publication',async()=>{
 for(const bad of [{quote:'invented quote'},{pageId:'p999'}]){
  const result=await run(material(),new Map(),{ask:(...args)=>{const a=answer(...args);Object.assign(a.rows[0].notes[0],bad);return a;}});
  assert.equal(result.gaps.length,1);assert.equal(result.stats.requests,1);
  assert.equal(coreSnapshot(courseKey,[{sourceKey:'source',links:[]}],result).status,'partial');
 }
 const result=await run(material(),new Map());const inventory=[{sourceKey:'source',versionId:'v1',links:[]}];
 assert.equal(coreSnapshot(courseKey,inventory,result).status,'complete');
 result.entries.forEach(e=>e.assessment='none');
 assert.equal(coreSnapshot(courseKey,inventory,result).status,'partial');
 assert.equal(CORE_LIMIT,1200000);
});
test('a provider error is not retried and an aborted request never stores generated work',async()=>{
 let calls=0;
 await assert.rejects(run(material(),new Map(),{ask:()=>{calls++;throw Error('unavailable');}}),/unavailable/);
 assert.equal(calls,1);
 const controller=new AbortController(),cache=new Map();
 await assert.rejects(run(material(),cache,{signal:controller.signal,ask:(...args)=>{controller.abort();return answer(...args);}}),{name:'AbortError'});
 assert.equal(cache.size,0);
});
test('citation resolution, incomplete and stale status and revision priorities',()=>{
 const items=[material()];
 const source={sourceKey:'source',versionId:'v1'};
 assert.equal(citedVersion(items,source).id,'v1');assert.equal(citedVersion([material('v2')],source),null);
 assert.equal(brainStatus({sources:[source]},{phase:'missed'},items),'20-minute target missed');
 assert.equal(brainStatus({sources:[source]},null,[material('v2')]),'Needs update');
 const entries=[{...source,title:'A',assessment:'scope'},{...source,title:'B',assessment:'past'}];
 assert.equal(studyPlan(entries,items,{}).at(0).name,'A');
 assert.equal(studyPlan(entries,items,{b:rateTopic('Review')}).at(0).name,'B');
 assert.equal(studyPlan(entries,items,{a:rateTopic('Confident')}).at(0).name,'B');
 assert.equal(studyPlan(entries,[material('v2')],{}).length,0);
});
test('selected scope rejects stale versions, memory tools, foreign documents and missing citations',async()=>{
 const item=material(),scope=sourceScope('selected',['v1']);
 assert.equal(scope.web,false);assert.equal(sourceScope('web').web,true);
 assert.deepEqual(scopedItems([item,material('other')],scope),[item]);
 assert.throws(()=>scopedItems([material('other')],scope));assert.throws(()=>sourceScope('selected'));
 assert.throws(()=>scopeAnswer({paragraphs:[{sources:[]}]},[],scope));
 const index=await indexBrain([item],courseKey),perform=createCourseTools({index,courseKey,evidence:[],strict:true});
 await assert.rejects(perform('read_learning_memory',{}),/Only selected/);
 await assert.rejects(perform('read_saved_page',{documentId:'other',page:1}),/document ID/);
 assert.equal((await perform('read_saved_page',{documentId:'v1',page:5})).page,5);
});
test('no active source editing, browser debugger or terminal controls',async()=>{
 const read=path=>fs.readFile(new URL('../'+path,import.meta.url),'utf8');
 const manifest=JSON.parse(await read('extension/manifest.json'));
 assert.ok(!manifest.permissions.includes('debugger'));
 assert.doesNotMatch(await read('extension/hub.html'),/tutor-(terminal|browser|development)-mode/);
 assert.doesNotMatch(await read('tutor-host/chatgpt-host.mjs'),/api\/develop|browser-result|SourceDeveloper/);
});

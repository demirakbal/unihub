import test from 'node:test';
import assert from 'node:assert/strict';
test('filename matching is course-scoped and does not merge titled metadata pages',async()=>{
 const {findNamedMaterial}=await import('../extension/brain-inventory.js');
 const saved=[{sourceKey:'remote',versions:[{fileName:'Lecture.pdf'}]},{sourceKey:'page',versions:[{title:'Lecture'}]}];
 assert.equal(findNamedMaterial({fileName:'Lecture.pdf'},saved)?.sourceKey,'remote');
 assert.equal(findNamedMaterial({fileName:'New.pdf'},saved),undefined);
 assert.equal(findNamedMaterial({title:'Lecture'},saved),undefined);
});
test('incremental seed preserves unchanged knowledge and checks but excludes updated and removed versions',async()=>{
 const {carryForwardBrain}=await import('../extension/brain-inventory.js');
 const previous={id:'old',documents:{a:'v1',b:'v2',gone:'v0'},entries:[{id:'ea',sourceKey:'a',versionId:'v1',sourcePath:'slides',content:'verified'},{id:'eb',sourceKey:'b',versionId:'v2',sourcePath:''}],batches:[{key:'ka',sourceKey:'a',versionId:'v1',units:['u1']},{key:'kb',sourceKey:'b',versionId:'v2',units:['u2']}],verification:{documents:{a:{versionId:'v1'},b:{versionId:'v2'}}},questionCoverage:{a:[{label:'1',unitId:'u1',entryIds:['ea']}]}};
 const before=JSON.stringify(previous),items=[{sourceKey:'a',versions:[{id:'v1',path:'slides'}]},{sourceKey:'b',versions:[{id:'v3'}]},{sourceKey:'new',versions:[{id:'v4'}]}];
 const result=carryForwardBrain(previous,items);
 assert.deepEqual(result.documents,{a:'v1'});assert.deepEqual(result.entries.map(e=>e.id),['ea']);
 assert.deepEqual(result.batches.map(b=>b.key),['ka']);assert.deepEqual(Object.keys(result.verification.documents),['a']);
 result.entries[0].content='changed draft';assert.equal(JSON.stringify(previous),before);
});
test('readable contents distinguishes included, new, updated, reference-only and excluded sources',async()=>{
 const {brainContents,brainContentsText}=await import('../extension/brain-inventory.js');
 const items=['old','new','updated','ref','excluded'].map(k=>({sourceKey:k,versions:[{id:k==='updated'?'u2':k,fileName:k+'.pdf'}]}));
 const build={id:'active',status:'complete',sources:[{sourceKey:'old',versionId:'old'},{sourceKey:'updated',versionId:'u1'},{sourceKey:'ref',versionId:'ref'}],entries:[{sourceKey:'old',topics:['Vectors']}],sourceFiles:{old:'Lectures/old.pdf'}};
 const result=brainContents('123',items,build,{selected:new Set(['old','new','updated','ref'])});
 assert.deepEqual(result.sources.map(s=>s.status),['included','new_pending','updated_pending','reference_only','excluded']);
 const text=brainContentsText(result);assert.match(text,/old.pdf.*Included/);assert.match(text,/updated.pdf.*Updated.*waiting/);assert.match(text,/new.pdf.*New.*waiting/);assert.match(text,/reference only/);
});

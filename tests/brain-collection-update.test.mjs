import test from 'node:test';
import assert from 'node:assert/strict';
test('existing additions fetch current content and preserve version history, including reversions',async()=>{
 const {collectCurrentMaterial}=await import('../extension/brain-collection-update.js');
 const item={sourceKey:'s',prepared:{text:'stale preview'}},versions=['original','revised'];let reads=0;
 const deps={existing:true,updated:true,prepare:async()=>{reads++;return {text:'original'};},allow:async()=>true,save:async(content,options)=>{assert.equal(options.restoreVersion,true);assert.equal(options.forceVersion,true);versions.push(content.text);return 'saved';}};
 assert.equal(await collectCurrentMaterial(item,deps),'saved');
 assert.equal(reads,1);assert.deepEqual(versions,['original','revised','original']);
 await assert.rejects(collectCurrentMaterial(item,{...deps,prepare:async()=>{throw Error('offline');}}),/offline/);
 assert.equal(versions.length,3);
});

test('known filenames are skipped until explicitly marked updated',async()=>{
 const {collectCurrentMaterial}=await import('../extension/brain-collection-update.js');
 const result=await collectCurrentMaterial({sourceKey:'known'},{existing:true,prepare:async()=>{throw Error('must not fetch');},allow:async()=>true,save:async()=>{throw Error('must not save');}});
 assert.equal(result,'unchanged');
});

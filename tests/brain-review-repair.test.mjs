import test from 'node:test';
import assert from 'node:assert/strict';
test('review repair resolves unique labels locally and sends only ambiguous references',async()=>{
 const {repairReviewReferences}=await import('../extension/brain-review-repair.js');
 const outline=[{id:'u1',label:'Page 1'},{id:'u2',label:'Page 2'}];
 let calls=0;
 const local=await repairReviewReferences({needsReview:['Page 1','u2'],entries:[{content:'large notes'}]},outline,async()=>{throw Error('unnecessary request');});
 assert.deepEqual(local,['u1','u2']);
 const repaired=await repairReviewReferences({needsReview:['the other page'],entries:[{content:'large notes'}]},outline,async data=>{calls++;assert.equal(data.response,undefined);assert.deepEqual(data.references,['the other page']);return {needsReview:['u2']};});
 assert.deepEqual(repaired,['u2']);assert.equal(calls,1);
 await assert.rejects(repairReviewReferences({needsReview:['unknown']},outline,async()=>({needsReview:[]})),/could not/);
});

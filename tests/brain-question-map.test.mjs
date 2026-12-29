import test from 'node:test';
import assert from 'node:assert/strict';
test('question links follow final note IDs and retain missing mappings explicitly',async()=>{
 const {documentQuestionMap}=await import('../extension/brain-question-map.js');
 const source={title:'Question',content:'Find the normal',sources:['p1']};
 const result={entries:[source],questionCoverage:[{label:'1a',unitId:'p1',entryIndexes:[0]}]};
 assert.deepEqual(documentQuestionMap(result,[{...source,id:'final'}]),[{label:'1a',unitId:'p1',entryIds:['final'],status:'linked'}]);
 assert.equal(documentQuestionMap(result,[])[0].status,'needs review');
 assert.equal(result.questionCoverage[0].entryIndexes[0],0);
});
test('restoring mappings ignores malformed and foreign cached references',async()=>{
 const {restoreQuestionMaps}=await import('../extension/brain-question-map.js');
 const build={batches:[{sourceKey:'s',units:['p1']}],entries:[{id:'final',content:'answer',sources:['p1']}]};
 restoreQuestionMaps(build,[{questionCoverage:[{label:'bad',unitId:'p1'}]},{entries:[{content:'answer',sources:['p1']}],questionCoverage:[{label:'1a',unitId:'p1',entryIndexes:[0]},{label:'foreign',unitId:'p2',entryIndexes:[0]}]}]);
 assert.deepEqual(build.questionCoverage.s,[{label:'1a',unitId:'p1',entryIds:['final'],status:'linked'}]);
});

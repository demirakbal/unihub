import test from 'node:test';
import assert from 'node:assert/strict';
test('one tutor inventory preserves directory capabilities and organized annotations',async()=>{
 const {brainContextPayload}=await import('../extension/brain-context-payload.js');
 const directory=[{documentId:'v1',sourceKey:'s1',title:'Lecture',pages:5,links:[{url:'https://example.org'}],visualAvailable:true}];
 const organized={coordinator:{materials:[{documentId:'v1',sourceKey:'s1',title:'Lecture',topics:['Matrices'],status:'built'}],groups:[]},knowledge:{entries:[]}};
 const result=brainContextPayload(directory,organized);
 assert.equal(result.COURSE_DIRECTORY,undefined);
 assert.deepEqual(result.ORGANIZED_BRAIN.coordinator.materials[0],{...organized.coordinator.materials[0],...directory[0]});
 assert.deepEqual(brainContextPayload(directory,null),{COURSE_DIRECTORY:directory});
 assert.deepEqual(organized.coordinator.materials[0].pages,undefined);
});

import test from 'node:test';
import assert from 'node:assert/strict';
test('retrieval matches source-defined acronyms and word forms without extra model calls',async()=>{
 const {rankBrainEntries}=await import('../extension/brain-retrieval.js');
 const entries=[{id:'a',title:'Vector Space Model (VSM)',topics:['Retrieval'],content:'Weight the document vectors.'},{id:'b',title:'Matrices',topics:['Algebra'],content:'Matrix transformations.'},{id:'c',title:'Unrelated',topics:[],content:'Other content.'}];
 assert.equal(rankBrainEntries(entries,'Explain VSM')[0].id,'a');
 assert.equal(rankBrainEntries(entries,'How does a matrix work?')[0].id,'b');
 assert.equal(rankBrainEntries(entries,'document vector')[0].id,'a');
});
test('all topic labels connect related notes without duplicating their content',async()=>{
 const {topicPackets}=await import('../extension/brain-course-layer.js');
 const entries=[{id:'a',title:'A',topics:['Lighting','Vectors'],content:'One'},{id:'b',title:'B',topics:['Vectors'],content:'Two'},{id:'c',title:'C',topics:['Search'],content:'Three'}];
 const packets=topicPackets(entries);
 assert.ok(packets.some(p=>p.entries.some(e=>e.id==='a')&&p.entries.some(e=>e.id==='b')));
 assert.deepEqual(packets.flatMap(p=>p.entries.map(e=>e.id)).sort(),['a','b','c']);
});

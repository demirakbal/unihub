import test from 'node:test';
import assert from 'node:assert/strict';
import {localOriginalReader} from '../extension/brain-local-read.js';
const v={id:'v1',title:'Lecture',mime:'text/plain'},items=[{sourceKey:'lecture',versions:[v]}];
test('build lookup reads only its selected registered original and never scans',async()=>{
 const calls=[],client={folder:async value=>{calls.push(value);if(value.action==='catalogue')return {entries:[{sourceKey:'lecture',versionId:'v1',path:'Lectures/one.txt',fileHash:'abc'}]};assert.equal(value.action,'read-source');return {hash:'abc',data:btoa('local bytes')};}};
 const reader=await localOriginalReader(client,items);assert.equal(await (await reader.read(v)).text(),'local bytes');assert.equal(calls.length,2);assert.equal(calls[1].expectedHash,'abc');assert.deepEqual(reader.sourceFiles,{lecture:'Lectures/one.txt'});
});
test('unregistered or changed source version cannot silently use a browser copy',async()=>{
 await assert.rejects(localOriginalReader({folder:async()=>({entries:[]})},items),/not ready/);
 const reader=await localOriginalReader({folder:async v=>v.action==='catalogue'?{entries:[{sourceKey:'lecture',versionId:'v1',path:'one',fileHash:'abc'}]}:{hash:'different',data:btoa('wrong')}},items);
 await assert.rejects(reader.read(v),/changed/);
});

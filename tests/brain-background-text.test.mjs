import test from 'node:test';
import assert from 'node:assert/strict';
import {queueMaterialText,extractSavedText} from '../extension/material-extraction.js';

// The storage fixture exposes only exact key reads. A bulk scan or second
// read of the same original fails the foreground/background sharing check.
test('local parsing shares work with a build, isolates revisions and survives failed and cancelled files',async t=>{
 const course='123',source='lecture',key=JSON.stringify([course,source]);
 const versions=['first','second','bad','cancelled','last'].map(id=>({id,fileId:id,fileName:id+'.txt'}));
 const item={versions},reads=[];
 const request=result=>{const r={result};queueMicrotask(()=>r.onsuccess());return r;};
 globalThis.DOMMatrix=class {};
 globalThis.indexedDB={open:()=>request({transaction(name){
  const tx={objectStore:()=>({
   get:k=>{
    if(name==='items'){assert.equal(k,key);return request(structuredClone(item));}
    assert.equal(name,'files');reads.push(k);return request(new Blob([k==='bad'?'':k+' lecture']));
   },
   put:r=>{item.versions=r.versions;}
  })};
  setImmediate(()=>tx.oncomplete?.());return tx;
 }})};
 t.after(()=>{delete globalThis.indexedDB;delete globalThis.DOMMatrix;});
 const first=queueMaterialText(course,source,versions[0]);
 assert.equal(first,queueMaterialText(course,source,versions[0]));
 const foreground=extractSavedText(course,source,versions[0]);
 assert.equal(await first,true);
 assert.equal((await foreground).segments[0].text,'first lecture');
 assert.equal(queueMaterialText(course,source,item.versions[0]),undefined);
 const abort=new AbortController();
 const second=queueMaterialText(course,source,versions[1]);
 const failed=queueMaterialText(course,source,versions[2]);
 const cancelled=queueMaterialText(course,source,versions[3],{signal:abort.signal});
 const last=queueMaterialText(course,source,versions[4]);abort.abort();
 assert.deepEqual(await Promise.all([second,failed,cancelled,last]),[true,false,false,true]);
 assert.equal(item.versions[0].extraction.segments[0].text,'first lecture');
 assert.equal(item.versions[1].extraction.segments[0].text,'second lecture');
 assert.equal(item.versions[2].extraction,undefined);
 assert.equal(item.versions[3].extraction,undefined);
 assert.deepEqual(reads,['first','second','bad','last']);
});

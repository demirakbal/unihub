import {test} from 'node:test';
import assert from 'node:assert/strict';
import {courseRequest} from '../extension/course-reader.js';

const courseKey='123',url='https://brightspace.rug.nl/content/enforced/123-test/file.pdf';
const file=()=>courseRequest({courseKey,operation:'file',url});
const release=({transferId})=>courseRequest({courseKey,operation:'file-release',transferId});
function setup(t,fetch){
 const names=['document','location','fetch','__uniHubDownloadPool','__uniHubMaterialTransfers'];
 const prior=names.map(k=>Object.getOwnPropertyDescriptor(globalThis,k));
 Object.assign(globalThis,{location:new URL(url),document:{querySelector:()=>null},fetch});
 t.after(()=>{
  for(const entry of globalThis.__uniHubMaterialTransfers.values())clearTimeout(entry.timer);
  names.forEach((name,i)=>prior[i]?Object.defineProperty(globalThis,name,prior[i]):delete globalThis[name]);
 });
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('four small Brightspace transfers overlap, then large or unknown bodies have exclusive use',async t=>{
 let mode='small';
 setup(t,async()=>new Response('data',{headers:mode==='unknown'?{}:{'content-length':mode==='large'?String(30*1024*1024):'4'}}));
 const small=await Promise.all(Array.from({length:4},file));
 assert.equal(new Set(small.map(s=>s.transferId)).size,4);
 assert.equal(globalThis.__uniHubDownloadPool.used,64*1024*1024);
 mode='large';const large=file();await tick();
 mode='unknown';const unknown=file();await tick();
 assert.equal(globalThis.__uniHubDownloadPool.waiting.length,2);
 await Promise.all(small.slice(0,3).map(release));
 assert.equal(globalThis.__uniHubDownloadPool.waiting.length,2);
 const chunk=await courseRequest({courseKey,transferId:small[3].transferId,operation:'file-chunk',offset:0});
 assert.equal(atob(chunk.base64),'data');
 await release(small[3]);
 const next=await large;
 assert.equal(globalThis.__uniHubDownloadPool.used,100*1024*1024);
 assert.equal(globalThis.__uniHubDownloadPool.waiting.length,1);
 await release(next);
 await release(await unknown);
 assert.equal(globalThis.__uniHubDownloadPool.used,0);
 assert.equal(globalThis.__uniHubMaterialTransfers.size,0);
});
test('failed reads release their reservation and oversized responses are rejected',async t=>{
 let fail=true;
 setup(t,async()=>fail?new Response(new ReadableStream({start(c){c.error(Error('interrupted'));}})):new Response('data',{headers:{'content-length':String(101*1024*1024)}}));
 assert.match((await file()).error,/interrupted/);
 assert.equal(globalThis.__uniHubDownloadPool.used,0);
 fail=false;
 assert.match((await file()).error,/collection limit/);
 assert.equal(globalThis.__uniHubDownloadPool.used,0);
 assert.match((await courseRequest({courseKey:'555',operation:'file',url})).error,/selected course/);
});

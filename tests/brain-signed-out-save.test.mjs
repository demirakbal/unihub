import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {localSaveBatch,saveBrainMaterialLocally} from '../extension/desktop-brain.js';

test('signed-out collection writes and verifies the local original and pending inventory',async t=>{
 const home=await fs.mkdtemp(path.join(os.tmpdir(),'unihub-signed-out-'));
 t.after(()=>fs.rm(home,{recursive:true,force:true}));
 await fs.mkdir(path.join(home,'Desktop'));
 t.mock.method(os,'homedir',()=>home);
 const {brainFolderAction}=await import('../tutor-host/brain-folders.mjs?isolated');
 const courseKey='991123',sourceKey='unit1',text='Synthetic slide notes';
 const items=[{courseKey,sourceKey,versions:[{id:'v1',title:'Lecture 1',text}]}],records=new Map(),storage={};
 const request=result=>{const r={result};queueMicrotask(()=>r.onsuccess());return r;};
 const actions=[],operations=[];
 // Only browser APIs and the native messaging transport are simulated.
 const globals={
  DOMMatrix:class {},window:new EventTarget(),document:{documentElement:{dataset:{}}},
  FileReader:class {async readAsDataURL(blob){this.result='data:;base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');this.onload();}},
  indexedDB:{open:()=>request({transaction(name){
   const tx={objectStore:()=>({get:k=>request(name==='items'?items.find(i=>JSON.stringify([i.courseKey,i.sourceKey])===k):records.get(k)),put:r=>records.set(r.key,r),
    index:()=>({getAll:()=>request(name==='items'?items:[...records.values()])})})};
   setImmediate(()=>tx.oncomplete?.());return tx;
  }})},
  chrome:{storage:{local:{get:async()=>storage,set:async value=>Object.assign(storage,value)}},runtime:{sendMessage:async m=>{
   actions.push(m.action);assert.equal(m.action,'status');
   return {state:'stopped',signedIn:false,bridgeKey:'fixture',protocolVersion:30,brainFolders:true,brainJobs:true};
  }}},
  fetch:async(url,options)=>{
   assert.equal(url,'http://127.0.0.1:11435/api/brain-job');assert.equal(options.headers['X-UniHub-Key'],'fixture');
   const request=JSON.parse(options.body);
   if(request.action==='status')return Response.json({state:'missing'});
   assert.equal(request.route,'/api/brain');operations.push(request.body.action);
   return Response.json({state:'completed',result:await brainFolderAction(request.body)});
  }
 };
 for(const [name,value] of Object.entries(globals)){
  const old=Object.getOwnPropertyDescriptor(globalThis,name);
  Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
  t.after(()=>old?Object.defineProperty(globalThis,name,old):delete globalThis[name]);
 }
 const oldLocks=Object.getOwnPropertyDescriptor(navigator,'locks');
 Object.defineProperty(navigator,'locks',{value:{request:(_,fn)=>fn()},configurable:true});
 t.after(()=>oldLocks?Object.defineProperty(navigator,'locks',oldLocks):delete navigator.locks);
 const result=await saveBrainMaterialLocally(courseKey,sourceKey);
 assert.ok(result.folder.startsWith(home+path.sep));
 assert.match(result.path,/^Lectures & slides\/Lecture 1 .*\.md$/);
 assert.equal(await fs.readFile(path.join(result.folder,result.path),'utf8'),text);
 assert.match(await fs.readFile(path.join(result.folder,'Brain','Brain-contents.txt'),'utf8'),/Lecture 1 · New — waiting for Build Brain/);
 await saveBrainMaterialLocally(courseKey,sourceKey);
 assert.deepEqual(actions,['status','status']);
 assert.deepEqual(operations,['catalogue','write','derived-inventory','catalogue','verify-source','derived-inventory']);
 // A partial import (including a Stop) flushes confirmed saves exactly once.
 actions.length=operations.length=0;
 const batch=localSaveBatch(courseKey);
 for(let i=2;i<=25;i++){
  const key='unit'+i;
  items.push({courseKey,sourceKey:key,versions:[{id:'v'+i,title:'Lecture '+i,text}]});
  await batch.save(key);
 }
 assert.equal(operations.includes('derived-inventory'),false);
 await batch.save('unit25');
 await batch.finish();await batch.finish();
 assert.deepEqual(actions,['status']);
 assert.deepEqual(operations,['catalogue',...Array(24).fill('write'),'verify-source','derived-inventory']);
 assert.match(await fs.readFile(path.join(result.folder,'Brain','Brain-contents.txt'),'utf8'),/Lecture 25 · New/);
 // An external writer registers the next source after we read the catalogue.
 const stale=localSaveBatch(courseKey);
 await stale.save('unit1');
 items.push({courseKey,sourceKey:'collision',versions:[{id:'different',title:'Changed',text}]});
 const original=await brainFolderAction({courseKey,courseName:'Fixture',action:'write',sourceKey:'collision',versionId:'outside',path:'Custom/file.md',data:btoa('outside'),expectedHash:null});
 await assert.rejects(stale.save('collision'),/registration changed/);
 assert.equal(await fs.readFile(path.join(original.folder,original.entry.path),'utf8'),'outside');
 assert.equal(records.get(JSON.stringify([courseKey,'local-original','collision'])).value.status,'pending');
 // Simulate closing the tab before finish, then re-opening and skipping
 // every unchanged item. No file is written again during recovery.
 operations.length=0;
 const recovery=localSaveBatch(courseKey);
 await recovery.finish();await recovery.finish();
 assert.deepEqual(operations,['derived-inventory']);
});

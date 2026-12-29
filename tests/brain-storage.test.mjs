import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import {DESKTOP,STAGING,originalCache,fileDigest,readOriginal} from '../extension/desktop-originals.js';
import {readMaterialFile,saveMaterial,readMaterial,listMaterials,fileRecord,migrateApprovedCopy} from '../extension/material-store.js';
import {auditOriginals,storageTotals} from '../extension/brain-storage.js';
import {saveBrainMaterialLocally,localSaveBatch} from '../extension/desktop-brain.js';
import {putBrainRecord,brainRecords} from '../extension/brain-state.js';
import {finishPending,pendingOriginals} from '../extension/material-recovery.js';

test('bounded original cache evicts least recently used files and never caches oversized ones',()=>{
 const cache=originalCache(5);
 const b=new Blob(['12']);cache.put('one',b);cache.put('two',b);
 assert.equal(cache.get('one'),b);cache.put('three',b);
 assert.equal(cache.get('two'),undefined);assert.equal(cache.get('one'),b);
 cache.put('large',new Blob(['123456']));assert.equal(cache.get('large'),undefined);
});
test('a mismatched payload cannot populate the offline cache',async()=>{
 const hash=await fileDigest(new Blob(['right']));
 const ref={kind:DESKTOP,courseKey:'991',sourceKey:'other',versionId:'v3',hash,size:5};
 await assert.rejects(readOriginal(ref,async()=>({exists:true,hash,data:btoa('wrong')})),/does not match/);
 await assert.rejects(readOriginal(ref,async()=>{throw Error('offline');}),/offline/);
});
test('shared browser file IDs and earlier revisions never count as reclaimable',async()=>{
 const v={fileId:'x',size:3,id:'a'};
 const rows=await auditOriginals({keys:async()=>[['123','s'],['123','t']],item:async(k,id)=>({versions:[{...v,fileId:id},v]}),get:async()=>new Blob(['abc']),read:async()=>assert.fail()});
 assert.equal(rows.length,4);assert.deepEqual(storageTotals(rows),{bytes:0,count:0});
 assert.equal(rows.filter(r=>r.status.startsWith('Shared')).length,2);
});

// Browser APIs and transport are isolated. All Desktop operations use the
// production helper with a fresh temporary home and no network or credentials.
test('new imports, legacy review, citations, rebuild and recovery',async t=>{
 const home=await fs.mkdtemp(path.join(os.tmpdir(),'unihub-storage-'));
 t.after(()=>fs.rm(home,{recursive:true,force:true}));
 await fs.mkdir(path.join(home,'Desktop'));t.mock.method(os,'homedir',()=>home);
 const {brainFolderAction}=await import('../tutor-host/brain-folders.mjs?storage');
 const stores={items:new Map(),files:new Map(),records:new Map()},storage={},calls=[];
 const request=result=>{const r={result:structuredClone(result)};queueMicrotask(()=>r.onsuccess());return r;};
 const db={transaction(){
  let aborted=false;
  const tx={abort(){aborted=true;},objectStore(name){
   const store=stores[name];
   return {get:k=>request(store.get(k)),getAllKeys:()=>request([...store.keys()]),
    put:(v,k)=>store.set(k??v.key,structuredClone(v)),
    index:()=>({getAll:key=>request([...store.values()].filter(i=>i.courseKey===key))})};
  }};
  setImmediate(()=>aborted?tx.onabort?.():tx.oncomplete?.());return tx;
 }};
 let offline=false,failWrite=false;
 const globals={indexedDB:{open:()=>{const r={result:db};queueMicrotask(()=>r.onsuccess());return r;}},
  self:globalThis,DOMMatrix:class{},window:new EventTarget(),document:{documentElement:{dataset:{}}},
  FileReader:class{async readAsDataURL(blob){this.result='data:;base64,'+Buffer.from(await blob.arrayBuffer()).toString('base64');this.onload();}},
  chrome:{storage:{local:{get:async()=>storage,set:async o=>Object.assign(storage,o)}},runtime:{sendMessage:async m=>{
   assert.equal(m.action,'status');return {state:'stopped',signedIn:false,protocolVersion:30,brainJobs:true,brainFolders:true,bridgeKey:'test'};
  }}},
  fetch:async(url,options)=>{
   if(offline)throw Error('offline');
   const body=JSON.parse(options.body),direct=url==='http://127.0.0.1:11435/api/brain';
   if(!direct){
    assert.equal(url,'http://127.0.0.1:11435/api/brain-job');
    if(body.action==='status')return Response.json({state:'missing'});
    assert.equal(body.route,'/api/brain','no live model calls');
    assert.ok(!['read','read-source'].includes(body.body.action),'no file contents in receipts');
   }
   const op=direct?body:body.body;calls.push(op.action);
   if(failWrite&&op.action==='write')throw Error('simulated disk failure');
   const result=await brainFolderAction(op);
   return Response.json(direct?result:{state:'completed',result});
  }};
 for(const [name,value] of Object.entries(globals)){
  const old=Object.getOwnPropertyDescriptor(globalThis,name);
  Object.defineProperty(globalThis,name,{value,configurable:true,writable:true});
  t.after(()=>old?Object.defineProperty(globalThis,name,old):delete globalThis[name]);
 }
 const {indexBrain}=await import('../extension/tutor-brain.js');
 const {buildBrain}=await import('../extension/brain-builder.js');
 const {focusCourse}=await import('../extension/brain-focus.js');
 const {brainModel}=await import('../extension/brain-client.js');
 const {citedVersion}=await import('../extension/brain-view.js');
 const courseKey='993421',sourceKey='topic:2',courseName='Test';
 const version=async()=>(await readMaterial(courseKey,sourceKey)).versions.at(-1);
 const text='Histogram equalization adjusts intensity using a cumulative distribution of pixel counts.';
 const extraction={engine:'fixture',extractedAt:'2026-12-01',segments:[1,2].map(page=>({page,label:'Page '+page,text}))};
 const add=(bytes,options)=>saveMaterial({courseKey,sourceKey,title:'Lecture',fileName:'Lecture.pdf',mime:'application/pdf',blob:new Blob([bytes]),extraction},options);
 await add('first revision');
 const v=await version();
 assert.equal((await fileRecord(v.fileId)).kind,STAGING);
 assert.deepEqual(storageTotals(await auditOriginals()),{count:0,bytes:0});
 failWrite=true;
 await assert.rejects(saveBrainMaterialLocally(courseKey,sourceKey),/disk failure/);
 assert.equal(await (await readMaterialFile(v.fileId)).text(),'first revision');
 failWrite=false;
 const saved=await saveBrainMaterialLocally(courseKey,sourceKey);
 assert.ok(saved.folder.startsWith(home+path.sep));
 const ref=await fileRecord(v.fileId);
 assert.equal(ref.kind,DESKTOP);assert.ok(!('blob' in ref));
 const file=path.join(saved.folder,saved.path);
 assert.equal(await fs.readFile(file,'utf8'),'first revision');
 const items=await listMaterials(courseKey);
 offline=true;
 assert.equal(await (await readMaterialFile(v.fileId)).text(),'first revision');
 const index=await indexBrain(items,courseKey);
 assert.ok(index.passages.some(p=>p.page===2&&p.text===text));
 offline=false;
 const settings=brainModel(),generation=crypto.randomUUID();
 const {BRAIN_ALGORITHM}=await import('../extension/brain-version.js');
 // Simulate a compatible paused run. Unversioned caches must no longer resume.
 await putBrainRecord(courseKey,'progress','current',{mode:'focused',phase:'paused',algorithm:BRAIN_ALGORITHM,generation});
 await focusCourse({items,index,settings,generation,read:async()=>null,save:(key,value)=>putBrainRecord(courseKey,'focus',key,value),
  ask:async()=>({rows:[{key:'g0',notes:[{topic:'Histogram',summary:text,pageId:'p1',quote:'Histogram equalization',assessment:'scope'}]}]})});
 const rebuild=()=>buildBrain(courseKey,[sourceKey],'test');
 const build=await rebuild();
 assert.equal(build.status,'complete');assert.equal(build.stats.requests,0);
 assert.equal(build.entries[0].locations[0].page,2);assert.equal(citedVersion(items,build.entries[0]).id,v.id);
 const overview=await fs.readFile(path.join(saved.folder,'Brain','builds',build.id,'Overview.md'),'utf8');
 assert.match(overview,/#page=2/);
 await fs.rename(file,file+'.moved');
 await assert.rejects(rebuild(),/missing/);
 const cold=await import('../extension/desktop-originals.js?cold');
 await assert.rejects(cold.readOriginal(ref),/missing/);
 await fs.rename(file+'.moved',file);
 await fs.writeFile(file,'changed out of band');await assert.rejects(rebuild(),/changed/);
 await fs.writeFile(file,'first revision');
 assert.equal((await rebuild()).stats.requests,0);
 await add('second revision');await saveBrainMaterialLocally(courseKey,sourceKey);
 const old=citedVersion(await listMaterials(courseKey),build.entries[0]);
 assert.equal(old.id,v.id);
 assert.equal(await (await cold.readOriginal(await fileRecord(old.fileId))).text(),'first revision');
 assert.equal(await fs.readFile(file,'utf8'),'second revision');
 assert.ok(calls.includes('read-source'));
 const latest=await version();
 await brainFolderAction({action:'trash',courseKey,courseName,sourceKey,versionId:latest.id,path:saved.path,expectedHash:latest.fileHash});
 await add('second revision',{restage:true,restoreVersion:true});
 assert.equal((await version()).id,latest.id);
 assert.equal((await fileRecord(latest.fileId)).kind,STAGING);
 await saveBrainMaterialLocally(courseKey,sourceKey);
 assert.equal((await fileRecord(latest.fileId)).kind,DESKTOP);
 assert.equal(await fs.readFile(file,'utf8'),'second revision');
 await fs.rename(file,file+'.missing');
 await add('third revision');
 await saveBrainMaterialLocally(courseKey,sourceKey);
 assert.equal(await fs.readFile(file,'utf8'),'third revision');
 assert.equal(await fs.readFile(file+'.missing','utf8'),'second revision');

 // Legacy file, exact bytes and stable version identity. Cancel, change the
 // disk file between review and approval, then approve only the restored copy.
 const legacy='legacy',blob=new Blob(['abcdé']),hash=await fileDigest(blob),key=JSON.stringify([courseKey,legacy]);
 const original={id:'legacy-version',fileId:'legacy-file',title:'Archived',size:blob.size,hash:'metadata',extraction};
 stores.items.set(key,{key,courseKey,sourceKey:legacy,versions:[original]});stores.files.set(original.fileId,blob);
 const mirror=await brainFolderAction({courseName,courseKey,action:'write',path:'Files/legacy.txt',sourceKey:legacy,versionId:original.id,expectedHash:null,data:Buffer.from(await blob.arrayBuffer()).toString('base64')});
 const disk=path.join(mirror.folder,mirror.entry.path);
 const rows=await auditOriginals(),row=rows.find(r=>r.sourceKey===legacy);
 assert.deepEqual(storageTotals(rows),{count:1,bytes:6});
 assert.equal(await migrateApprovedCopy(row,()=>false),false);
 assert.ok(await fileRecord(original.fileId) instanceof Blob);
 await fs.writeFile(disk,'abcdef');
 await assert.rejects(migrateApprovedCopy(row,()=>true),/changed/);
 assert.equal(storageTotals(await auditOriginals()).bytes,0);
 assert.ok(await fileRecord(original.fileId) instanceof Blob);
 await fs.writeFile(disk,Buffer.from(await blob.arrayBuffer()));
 assert.equal(await migrateApprovedCopy(row,()=>true),true);
 assert.equal((await fileRecord(original.fileId)).kind,DESKTOP);
 assert.equal(await (await readMaterialFile(original.fileId)).text(),'abcdé');
 assert.deepEqual((await readMaterial(courseKey,legacy)).versions[0].extraction,extraction);
 assert.equal(storageTotals(await auditOriginals()).bytes,0);

 // Replay a mixed 29-item browser backlog without using the Brightspace API.
 const retryCourse='993422';
 for(let i=0;i<29;i++){
  const sourceKey='notes-'+i;
  await saveMaterial({courseKey:retryCourse,sourceKey,title:'Week '+i,text:'Notes '+i,
    ...(i%2?{blob:new Blob(['Bytes '+i]),fileName:'notes-'+i+'.bin'}:{})});
  const v=(await readMaterial(retryCourse,sourceKey)).versions.at(-1);
  await putBrainRecord(retryCourse,'local-original',sourceKey,{versionId:v.id,status:'pending'});
 }
 const pending=async()=>pendingOriginals(await listMaterials(retryCourse),await brainRecords(retryCourse,'local-original',{withKeys:true}));
 const keys=[...await pending()];assert.equal(keys.length,29);
 calls.length=0;
 const recovered=await finishPending(keys,localSaveBatch(retryCourse));
 assert.deepEqual(recovered,{done:29,errors:[]});
 assert.equal((await pending()).size,0);
 assert.deepEqual(calls,['catalogue',...Array(29).fill('write'),'derived-inventory']);
 const catalog=await brainFolderAction({courseKey:retryCourse,action:'catalogue'});
 assert.equal(catalog.entries.length,29);
 for(const entry of catalog.entries){
  const n=Number(entry.sourceKey.split('-')[1]);
  assert.equal(await fs.readFile(path.join(catalog.folder,entry.path),'utf8'),(n%2?'Bytes ':'Notes ')+n);
 }
});

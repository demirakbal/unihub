import {needsPdfRefresh,PDF_TEXT_VERSION} from './pdf-text.js';
import {DESKTOP,STAGING,fileDigest,readOriginal,rememberOriginal,localRead} from './desktop-originals.js';
// Retain the original object-store keys. Existing Blob records stay browser-backed
// until the owner approves an individual verified migration.
const DATABASE='uniHubStudyMaterialsV1';
let connection;
function openDB(){
  if(!connection)connection=new Promise((resolve,reject)=>{
    const request=indexedDB.open(DATABASE,1);
    request.onupgradeneeded=()=>{
      const db=request.result;
      db.createObjectStore('items',{keyPath:'key'}).createIndex('courseKey','courseKey');
      db.createObjectStore('files');
    };
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>{connection=null;reject(request.error);};
  });return connection;
}
export async function listMaterials(courseKey){
  const db=await openDB();return new Promise((resolve,reject)=>{
    const request=db.transaction('items').objectStore('items').index('courseKey').getAll(courseKey);
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
}
export async function readMaterial(courseKey,sourceKey){
  const db=await openDB();return new Promise((resolve,reject)=>{
    const request=db.transaction('items').objectStore('items').get(JSON.stringify([courseKey,sourceKey]));
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
}
export async function fingerprint(material,fileHash){
  fileHash??=material.blob?await fileDigest(material.blob):'';
  const bytes=new TextEncoder().encode(JSON.stringify({text:material.text||'',links:material.links||[],reference:material.reference||'',fileHash}));
  return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export function savedState(item,hash){
  if(!item)return 'Not saved';
  if(!hash)return 'Already Saved';
  return item.versions.some(v=>v.hash===hash)?'Already saved · unchanged':'Changed · previous versions kept';
}
export async function saveMaterial(material,{restoreVersion=false,forceVersion=false,restage=false}={}){
  if(!/^[1-9][0-9]{0,17}$/.test(material.courseKey)||!material.sourceKey||!material.title||(!material.text&&!material.blob&&!material.reference&&!material.links?.length))throw Error('This item has no content to save.');
  const rawHash=material.blob?await fileDigest(material.blob):'';
  const hash=await fingerprint(material,rawHash),db=await openDB();
  const key=JSON.stringify([material.courseKey,material.sourceKey]);
  return new Promise((resolve,reject)=>{
    const tx=db.transaction(['items','files'],'readwrite'),store=tx.objectStore('items');let result='saved';
    const request=store.get(key);
    request.onsuccess=()=>{
      const old=request.result;
      const latest=old?.versions.at(-1),locationChanged=restoreVersion&&latest&&['title','fileName','path'].some(field=>latest[field]!==material[field]);
      // An explicit re-add after archival may have the original bytes again.
      // Reuse the version identity so existing citations continue to resolve.
      if(restage&&material.blob&&latest?.storage===DESKTOP&&latest.hash===hash&&latest.fileHash===rawHash){
        latest.storage=STAGING;
        tx.objectStore('files').put({kind:STAGING,blob:material.blob,hash:rawHash,versionId:latest.id},latest.fileId);
        store.put(old);return;
      }
      if(!forceVersion&&old&&((latest?.hash===hash&&!locationChanged)||(!restoreVersion&&old.versions.some(v=>v.hash===hash)))){result='unchanged';return;}
      const {blob,...metadata}=material;
      if(forceVersion){for(const field of ['id','savedAt','extraction','ocr'])delete metadata[field];}
      for(const field of ['fileId','fileHash','storage'])delete metadata[field];
      const version={...metadata,hash,id:crypto.randomUUID(),savedAt:new Date().toISOString()};
      if(blob){
        version.fileId=crypto.randomUUID();version.size=blob.size;version.fileHash=rawHash;version.storage=STAGING;
        // Crash recovery until the helper confirms the written bytes. A pending
        // object can never be mistaken for an existing browser-only original.
        tx.objectStore('files').put({kind:STAGING,blob,hash:rawHash,versionId:version.id},version.fileId);
      }
      store.put({key,courseKey:material.courseKey,sourceKey:material.sourceKey,versions:[...(old?.versions||[]),version]});
    };
    tx.oncomplete=()=>resolve(result);
    tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Save cancelled.'));
  });
}
export async function fileRecord(fileId){
  const db=await openDB();return new Promise((resolve,reject)=>{
    const request=db.transaction('files').objectStore('files').get(fileId);
    request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
  });
}

// Derived text is attached to an exact saved version. Its original, content hash,
// timestamps and sibling versions are never replaced by extraction.
export async function saveExtraction(courseKey,sourceKey,versionId,fileId,extraction){
  const visualPages=extraction?.format==='pdf'&&extraction.segments?.length&&extraction.segments.every((s,i)=>s.page===i+1);
  if((!visualPages&&!extraction?.segments?.some(s=>s.text))||!extraction.engine)throw Error('No extracted text to retain.');
  const db=await openDB();return new Promise((resolve,reject)=>{
    const tx=db.transaction('items','readwrite'),store=tx.objectStore('items');let result;
    const request=store.get(JSON.stringify([courseKey,sourceKey]));
    request.onsuccess=()=>{
      const item=request.result,version=item?.versions.find(v=>v.id===versionId&&v.fileId===fileId);
      if(!version){tx.abort();return;}
      // Concurrent clicks/tabs reuse the first completed extraction.
      if(version.extraction){
        const prior=version.extraction;
        if(!needsPdfRefresh(prior)||extraction.engine!==PDF_TEXT_VERSION){result=prior;return;}
        if(!visualPages||prior.segments.length!==extraction.segments.length||
           prior.segments.some((s,i)=>s.page!==extraction.segments[i].page||s.text&&!extraction.segments[i].text)){
          tx.abort();return;
        }
      }
      version.extraction=extraction;result=extraction;store.put(item);
    };
    tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Saved version unavailable. Nothing was changed.'));
  });
}

// OCR is additive derived data. Never replace an original or prior text extraction.
export async function saveOCR(courseKey,sourceKey,versionId,fileId,ocr){
 if(ocr?.engine!=='unihub-ocr-eng-v1'||!Array.isArray(ocr.segments)||!ocr.segments.some(s=>typeof s.text==='string'&&s.text.trim()))throw Error('No OCR text to save.');
 const db=await openDB();return new Promise((resolve,reject)=>{
  const tx=db.transaction('items','readwrite'),store=tx.objectStore('items');let result;
  const request=store.get(JSON.stringify([courseKey,sourceKey]));
  request.onsuccess=()=>{
   const item=request.result,version=item?.versions.find(v=>v.id===versionId&&v.fileId===fileId);
   if(!version){tx.abort();return;}
   if(version.ocr){result=version.ocr;return;}
   version.ocr=ocr;result=ocr;store.put(item);
  };
  tx.oncomplete=()=>resolve(result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('Saved version unavailable. Nothing was changed.'));
 });
}

export async function readMaterialFile(fileId){
  return readOriginal(await fileRecord(fileId));
}

// Audit one source at a time. Avoid loading all extracted documents into RAM.
export async function materialKeys(){
  const db=await openDB();return new Promise((resolve,reject)=>{
    const r=db.transaction('items').objectStore('items').getAllKeys();
    r.onsuccess=()=>resolve(r.result.map(k=>JSON.parse(k)));r.onerror=()=>reject(r.error);
  });
}

async function commitReference(ref,legacy){
 const db=await openDB();
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(['items','files'],'readwrite'),items=tx.objectStore('items'),files=tx.objectStore('files');
  tx.oncomplete=()=>resolve();tx.onabort=tx.onerror=()=>reject(tx.error||Error('The saved version changed. Check storage again.'));
  const request=items.get(JSON.stringify([ref.courseKey,ref.sourceKey]));
  request.onsuccess=()=>{
   const item=request.result,v=item?.versions.at(-1);
   if(!v||v.id!==ref.versionId||v.fileId!==ref.fileId||v.size!==ref.size||v.hash!==ref.versionHash){tx.abort();return;}
   const file=files.get(ref.fileId);
   file.onsuccess=()=>{
    const r=file.result;
    if(legacy?(!(r instanceof Blob)||r.size!==ref.size||v.storage):
       (r?.kind!==STAGING||v.storage!==STAGING||r.hash!==ref.hash||r.versionId!==v.id||v.fileHash!==ref.hash)){
     tx.abort();return;
    }
    v.storage=DESKTOP;v.fileHash=ref.hash;
    items.put(item);files.put(ref,ref.fileId);
   };
  };
 });
}

export function desktopRef(courseKey,sourceKey,v,hash){
 return {kind:DESKTOP,courseKey,sourceKey,versionId:v.id,versionHash:v.hash,fileId:v.fileId,hash,size:v.size,mime:v.mime||'application/octet-stream'};
}

export async function finishStaging(courseKey,sourceKey,v,entry){
 if(v.storage!==STAGING)return;
 if(entry?.versionId!==v.id||entry.sourceKey!==sourceKey||entry.fileHash!==v.fileHash)throw Error('Desktop verification failed. The pending copy was kept.');
 const ref=desktopRef(courseKey,sourceKey,v,entry.fileHash);
 const pending=await fileRecord(v.fileId);
 if(pending?.kind!==STAGING||pending.hash!==entry.fileHash||pending.blob?.size!==v.size)throw Error('The pending original changed. Check the saved source.');
 await commitReference(ref,false);
 rememberOriginal(ref,pending.blob);
}

// This is the only path that can replace an old browser Blob. An audit result
// is never an instruction to migrate. Re-check both originals after approval.
export async function migrateApprovedCopy(row,approve){
 if(row.status!=='verified'||!row.ref||typeof approve!=='function'||await approve(row)!==true)return false;
 const ref=row.ref;
 return navigator.locks.request('uni-hub-desktop:'+ref.courseKey,async()=>{
  const {courseKey,sourceKey,versionId,hash,fileId,size}=ref;
  const blob=await fileRecord(fileId);
  if(!(blob instanceof Blob)||blob.size!==size||await fileDigest(blob)!==hash)throw Error('Browser original changed. Check storage again.');
  const result=await localRead({courseKey,sourceKey,versionId,action:'verify-source',expectedHash:hash});
  if(!result.exists||result.hash!==hash||result.size!==size||result.path!==row.path)throw Error('Desktop verification failed. Browser original kept.');
  await commitReference(ref,true);
  return true;
 });
}

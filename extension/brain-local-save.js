import {materialCategory} from './material-category.js';
const clean=name=>String(name||'Source').replace(/[\x00-\x1f/\\:]/g,'-').replace(/^\.+/,'').trim().slice(0,150)||'Source';
// Caller holds the course's Desktop lock. Existing registrations own their paths.
export async function saveLocalOriginal({sourceKey,version:v,excerptKey},{client,catalogue,get,put,suffix,encode,onProgress=()=>{}}){
 const previous=await get(sourceKey),state=previous?.versionId===v.id?previous:{versionId:v.id,status:'pending'};
 await put(sourceKey,{...state,status:'pending'});
 try{
  catalogue??=await client.folder({action:'catalogue'});
  const entry=catalogue.byKey?catalogue.byKey.get(sourceKey):catalogue.entries.find(e=>e.sourceKey===sourceKey);
  let expectedHash=entry?.fileHash||null;
  if(entry?.versionId===v.id){
   const verified=await client.folder({action:'verify-source',sourceKey,versionId:v.id,expectedHash:entry.fileHash});
   if(verified.exists){await put(sourceKey,{...state,status:'ready',path:entry.path});return {...entry,folder:catalogue.folder};}
   expectedHash=null;
  }else if(entry&&v.fileHash){
   // A selected replacement can restore a missing original, but may never
   // overwrite an out-of-band edit or a file that appears after this check.
   const prior=await client.folder({action:'verify-source',sourceKey,versionId:entry.versionId,expectedHash:entry.fileHash});
   if(!prior.exists)expectedHash=null;
  }
  let relative=entry?.path||state.path;
  if(!relative){
   const original=clean(v.fileName||v.title),name=v.fileId?original:original.replace(/\.(md|txt)$/i,'')+'.md';
   const ext=name.match(/\.[^.]+$/)?.[0]||'',stem=ext?name.slice(0,-ext.length):name;
   relative=`${materialCategory(v)}/${stem} [${await suffix(sourceKey)}]${ext}`;
   state.path=relative;await put(sourceKey,{...state,status:'pending'});
  }
  onProgress(`Saving local original: ${relative}…`);
  const saved=await client.folder({action:'write',path:relative,expectedHash,...(v.fileHash?{contentHash:v.fileHash}:{}),expectedRegistration:entry?{path:entry.path,versionId:entry.versionId,fileHash:entry.fileHash}:null,data:await encode(v),sourceKey,versionId:v.id,...(excerptKey?{excerptKey}:{})});
  if(saved.entry?.versionId!==v.id||saved.entry?.sourceKey!==sourceKey)throw Error('The local save was not confirmed. Saved browser content is retained.');
  await put(sourceKey,{versionId:v.id,status:'ready',path:saved.entry.path});return {...saved.entry,folder:saved.folder};
 }catch(error){await put(sourceKey,{...state,status:'pending',error:error.message});throw error;}
}

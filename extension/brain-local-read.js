import {DESKTOP,readOriginal} from './desktop-originals.js';
// A registration lookup is not a filesystem scan or a two-way library sync.
export async function localOriginalReader(client,items){
 const checkVersions=items.map(i=>i.versions.at(-1)).filter(v=>v.fileHash).map(v=>v.id);
 const catalogue=await client.folder({action:'catalogue',...(checkVersions.length?{checkVersions}:{})}),entries=catalogue.entries||[];
 const registrations=new Map();
 for(const item of items){
  const v=item.versions.at(-1),entry=entries.find(e=>(e.sourceKey===item.sourceKey||e.excerptKey===item.sourceKey)&&e.versionId===v.id);
  if(!entry)throw Error(`${v.fileName||v.title}: local original is not ready. Finish Add to Brain or Add all to Brain before building. Existing analysis is retained.`);
  if(v.fileHash&&v.fileHash!==entry.fileHash)throw Error('Desktop version mismatch. Refresh Brain before building.');
  registrations.set(v.id,entry);
 }
 return {sourceFiles:Object.fromEntries(entries.map(e=>[e.sourceKey,e.path])),async read(v){
  const entry=registrations.get(v.id);if(!entry)throw Error('Original version was not registered for this build.');
  if(v.storage===DESKTOP){
   return readOriginal({kind:DESKTOP,courseKey:v.courseKey,sourceKey:entry.sourceKey,versionId:v.id,hash:v.fileHash,size:v.size,mime:v.mime},
    request=>client.folder(request));
  }
  const result=await client.folder({action:'read-source',sourceKey:entry.sourceKey,versionId:v.id,expectedHash:entry.fileHash});
  if(result.hash!==entry.fileHash||typeof result.data!=='string')throw Error('Local original changed during this build. Saved analysis is retained.');
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(result.data):Uint8Array.from(atob(result.data),c=>c.charCodeAt(0));
  return new Blob([bytes],{type:v.mime||'application/octet-stream'});
 }};
}

import {brainContents,brainContentsText} from './brain-inventory.js';
import {queueMaterialText} from './material-extraction.js';
import {STAGING,DESKTOP} from './desktop-originals.js';
import {listMaterials,readMaterial,readMaterialFile,saveMaterial,finishStaging} from './material-store.js';
import {readSources} from './sources.js';
import {readLibrary} from './library.js';
import {brainClient,connectBrain} from './brain-client.js';
import {materialCategory} from './material-category.js';
import {saveLocalOriginal} from './brain-local-save.js';
import {getBrainRecord,putBrainRecord} from './brain-state.js';
const ENDPOINT='http://127.0.0.1:11435/api/brain',SUPPORTED=/\.(pdf|pptx|docx|epub|txt|md|csv|png|jpe?g|webp)$/i;
// Keep page links in the Markdown copy as well as the browser's structured metadata.
function materialMarkdown(material){
 const links=[...(material.links||[]),...(material.reference?[{title:'Linked resource',url:material.reference}]:[])];
 const seen=new Set(),references=[];
 for(const link of links){
  try{
   const url=new URL(link.url);if(!['http:','https:'].includes(url.protocol)||url.username||url.password||seen.has(url.href))continue;
   seen.add(url.href);
   const title=String(link.title||url.href).replace(/[\r\n]+/g,' ').replace(/[\\\[\]]/g,'\\$&');
   references.push(`- [${title}](<${url.href.replace(/>/g,'%3E')}>)`);
  }catch{}
 }
 return [material.text||'',references.length?'Links:\n'+references.join('\n'):'',!material.text&&!references.length?material.url||'':''].filter(Boolean).join('\n\n');
}
const stateKey=key=>`uniHubDesktopBrain:${key}`;
const activeSyncs=new Map();
const clean=name=>String(name||'Source').replace(/[\x00-\x1f/\\:]/g,'-').replace(/^\.+/,'').trim().slice(0,150)||'Source';
const digest=async data=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',data))].map(x=>x.toString(16).padStart(2,'0')).join('');
const encode=blob=>new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(r.result.split(',')[1]);r.onerror=()=>reject(Error('Could not read saved original.'));r.readAsDataURL(blob);});
// One shared helper connection and registration catalogue per import. The
// Desktop lock serializes mutations, but is never held across downloads.
export function localSaveBatch(courseKey,{bridgeKey,onProgress=()=>{},signal}={}){
 let client,catalogue;
 async function helper(){
  client??=brainClient(courseKey,bridgeKey||await connectBrain({localOnly:true}),{onProgress});
  return client;
 }
 async function save(sourceKey){
  return navigator.locks.request('uni-hub-desktop:'+courseKey,async()=>{
   const version=(await readMaterial(courseKey,sourceKey))?.versions.at(-1);
   if(!version)throw Error('Saved material is unavailable.');
   const old=await getBrainRecord(courseKey,'local-original',sourceKey);
   await putBrainRecord(courseKey,'local-original',sourceKey,{...(old?.versionId===version.id?old:{}),versionId:version.id,status:'pending'});
   queueMaterialText(courseKey,sourceKey,version,{signal});
   try{
    await helper();
    if(!catalogue){
     const result=await client.folder({action:'catalogue'});
     catalogue={folder:result.folder,byKey:new Map(result.entries.map(e=>[e.sourceKey,e]))};
    }
    const saved=await saveLocalOriginal({sourceKey,version,...(version.replacesSourceKey?{excerptKey:version.replacesSourceKey}:{})},{
     client,catalogue,onProgress,
     get:key=>getBrainRecord(courseKey,'local-original',key),put:(key,value)=>putBrainRecord(courseKey,'local-original',key,value),
     suffix:async key=>(await digest(new TextEncoder().encode(key))).slice(0,8),
     encode:async v=>{const blob=v.fileId?await readMaterialFile(v.fileId):new Blob([materialMarkdown(v)],{type:'text/markdown'});if(!blob)throw Error('Saved original is missing.');return encode(blob);}
    });
    await finishStaging(courseKey,sourceKey,version,saved);
    catalogue.byKey.set(sourceKey,saved);catalogue.folder=saved.folder;
    const state=await desktopBrainState(courseKey),restored=new Set([sourceKey,'desktop-excerpt:'+sourceKey,version.replacesSourceKey].filter(Boolean));
    await chrome.storage.local.set({[stateKey(courseKey)]:{...state,inventoryPending:true,folder:saved.folder||state.folder,hidden:(state.hidden||[]).filter(key=>!restored.has(key)),missing:(state.missing||[]).filter(item=>!restored.has(item.sourceKey)),warnings:(state.warnings||[]).filter(message=>!message.startsWith(saved.path+':'))}});
    return saved;
   }catch(error){
    if(version.storage===STAGING)await putBrainRecord(courseKey,'local-original',sourceKey,{versionId:version.id,status:'pending',error:error.message});
    catalogue=null;
    throw Error(`Saved in Brain; local save is pending: ${error.message}`);
   }
  });
 }
 async function finish(){
  // Persist the pending flag with each confirmed save. If the tab closes,
  // the next import can repair the list even when all files are unchanged.
  return navigator.locks.request('uni-hub-desktop:'+courseKey,async()=>{
   const state=await desktopBrainState(courseKey);
   if(!state.inventoryPending)return;
   try{
    await updateBrainContents(courseKey,await helper());
    await chrome.storage.local.set({[stateKey(courseKey)]:{...state,inventoryPending:false}});
   }catch(error){throw Error('Originals saved. The Desktop contents list needs refreshing. '+error.message);}
   finally{window.dispatchEvent(new CustomEvent('tutor-brain-updated',{detail:{courseKey}}));}
  });
 }
 return {save,finish};
}
export async function saveBrainMaterialLocally(courseKey,sourceKey,options){
 const batch=localSaveBatch(courseKey,options);
 try{return await batch.save(sourceKey);}finally{await batch.finish();}
}
function decode(value,name){const bytes=Uint8Array.from(atob(value),c=>c.charCodeAt(0));return new File([bytes],name,{type:/\.pdf$/i.test(name)?'application/pdf':'application/octet-stream'});}
export async function desktopBrainState(courseKey){return (await chrome.storage.local.get(stateKey(courseKey)))[stateKey(courseKey)]||{hidden:[],folder:null,warnings:[]};}
export function mergeBrainItems(materials,excerpts,courseKey,hidden=[]){
 const hiddenKeys=new Set(hidden),overrides=new Set(materials.map(i=>i.versions.at(-1)?.replacesSourceKey).filter(Boolean));
 return [...materials.filter(i=>!hiddenKeys.has(i.sourceKey)),...excerpts.filter(i=>!overrides.has(i.sourceKey)&&!hiddenKeys.has('desktop-excerpt:'+i.sourceKey)&&i.versions.at(-1)?.kind!=='announcement').map(i=>({...i,courseKey}))];
}
const deletedKey=key=>`uniHubDeletedBrainSources:${key}`;
export async function restoreBrainMaterial(courseKey,sourceKey){
 if(!/^[1-9][0-9]{0,17}$/.test(courseKey)||typeof sourceKey!=='string'||!sourceKey)throw Error('Invalid material.');
 const key=deletedKey(courseKey),excerptKey='desktop-excerpt:'+sourceKey;
 const [stored,placement]=await Promise.all([chrome.storage.local.get(key),getBrainRecord(courseKey,'placement',sourceKey)]);
 const deleted=stored[key]||[];
 // Ordinary additions have nothing to restore. Do not wait for a full Desktop sync.
 if(!deleted.includes(sourceKey)&&!deleted.includes(excerptKey)&&!placement?.excluded)return;
 return navigator.locks.request('uni-hub-desktop:'+courseKey,async()=>{
  const current=(await chrome.storage.local.get(key))[key]||[];
  const next=current.filter(value=>value!==sourceKey&&value!==excerptKey);
  if(next.length!==current.length)await chrome.storage.local.set({[key]:next});
  const latest=await getBrainRecord(courseKey,'placement',sourceKey);
  if(latest?.excluded)await putBrainRecord(courseKey,'placement',sourceKey,{...latest,excluded:false});
 });
}
export async function deleteBrainMaterial(courseKey,sourceKey,{bridgeKey}={}){
 if(!/^[1-9][0-9]{0,17}$/.test(courseKey)||typeof sourceKey!=='string'||!sourceKey)throw Error('Invalid material.');
 return navigator.locks.request('uni-hub-desktop:'+courseKey,async()=>{
  const key=deletedKey(courseKey),deleted=new Set((await chrome.storage.local.get(key))[key]||[]);
  const materials=await listMaterials(courseKey),material=materials.find(i=>i.sourceKey===sourceKey);
  deleted.add(sourceKey);deleted.add('desktop-excerpt:'+sourceKey);
  const original=material?.versions.at(-1)?.replacesSourceKey;if(original){deleted.add(original);deleted.add('desktop-excerpt:'+original);}
  await chrome.storage.local.set({[key]:[...deleted]});
  window.dispatchEvent(new CustomEvent('tutor-brain-updated',{detail:{courseKey}}));
  if(bridgeKey){
   try{
    const library=await readLibrary(),courseName=library.courses.find(course=>course.courseKey===courseKey)?.name||`Course ${courseKey}`;
    const api=async values=>{
     const response=await fetch(ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json','X-UniHub-Key':bridgeKey},body:JSON.stringify({courseKey,courseName,...values}),signal:AbortSignal.timeout(120000)});
     const value=await response.json();if(!response.ok)throw Error(value.error||'Could not remove the local original.');return value;
    };
    const targets=new Set([sourceKey,'desktop-excerpt:'+sourceKey,...(original?[original,'desktop-excerpt:'+original]:[])]);
    const snapshot=await api({action:'scan'});
    for(const entry of snapshot.entries||[]){
     if(!targets.has(entry.sourceKey)&&!targets.has(entry.excerptKey))continue;
     const file=snapshot.files.find(file=>file.path===entry.path);
     if(file)await api({action:'trash',path:entry.path,expectedHash:file.hash,sourceKey:entry.sourceKey,versionId:entry.versionId});
    }
   }catch(error){throw Error(`Removed from Brain, but local original removal is pending: ${error.message}`);}
  }
 });
}
export async function courseBrainItems(courseKey){
 const [materials,sources,state]=await Promise.all([listMaterials(courseKey),readSources(courseKey),desktopBrainState(courseKey)]);
 const deleted=(await chrome.storage.local.get(deletedKey(courseKey)))[deletedKey(courseKey)]||[];
 const items=mergeBrainItems(materials,sources.items,courseKey,[...state.hidden,...deleted]);
 const {applyPlacements}=await import('./brain-actions.js');return applyPlacements(courseKey,items);
}
export function syncDesktopBrain(courseKey,bridgeKey,options={}){
 const existing=activeSyncs.get(courseKey);
 if(existing){if(options.onProgress){existing.listeners.add(options.onProgress);options.onProgress(existing.last);}return existing.job.finally(()=>existing.listeners.delete(options.onProgress));}
 const state={listeners:new Set(options.onProgress?[options.onProgress]:[]),last:'Waiting for this course’s Desktop library lock…'};
 const notify=text=>{state.last=text;for(const listener of state.listeners)listener(text);};
 notify(state.last);
 state.job=runSync(courseKey,bridgeKey,{...options,onProgress:notify}).finally(()=>activeSyncs.delete(courseKey));activeSyncs.set(courseKey,state);return state.job;
}
async function runSync(courseKey,bridgeKey,{onProgress=()=>{},onRequest=()=>{}}={}){
 if(!bridgeKey)throw Error('The local folder helper is unavailable. Reload Uni Hub to connect it.');
 return navigator.locks.request('uni-hub-desktop:'+courseKey,async()=>{
  // Each short exchange can reconnect to its saved job. There is no 120-second
  // deadline on a full scan, and a lost response cannot enqueue the scan twice.
  const client=brainClient(courseKey,bridgeKey,{onProgress,onRequest});
  let scanDirty=false;
  const api=async values=>{
   const value=await client.folder(values);
   // An unreadable original is not evidence that it was deleted. Never hide
   // saved material or publish a reduced inventory after a partial scan.
   if(values.action==='scan'&&value.unreadable?.length)throw Error(`Desktop originals could not be read: ${value.unreadable.join(', ')}. Saved materials and checkpoints are retained. Make those files available locally, then resume.`);
   if(values.action==='scan')scanDirty=false;else if(['write','register','trash'].includes(values.action))scanDirty=true;
   return value;
  };
  const deleted=new Set((await chrome.storage.local.get(deletedKey(courseKey)))[deletedKey(courseKey)]||[]);
  onProgress('Scanning this course’s Desktop originals…');
  let snapshot=await api({action:'scan'}),materials=await listMaterials(courseKey),sources=await readSources(courseKey);
  for(const entry of snapshot.entries){
   if(!deleted.has(entry.sourceKey)&&!(entry.excerptKey&&deleted.has(entry.excerptKey)))continue;
   const file=snapshot.files.find(f=>f.path===entry.path);
   if(file)await api({action:'trash',path:entry.path,expectedHash:file.hash,sourceKey:entry.sourceKey,versionId:entry.versionId});
  }
  if(scanDirty)snapshot=await api({action:'scan'});
  let entries=snapshot.entries,files=snapshot.files,warnings=[...(snapshot.warnings||[])],hidden=[];
  const initial=new Map(materials.map(i=>[i.sourceKey,i.versions.at(-1)]));
  for(const item of sources.items)if(item.versions.at(-1)?.kind!=='announcement')initial.set('desktop-excerpt:'+item.sourceKey,item.versions.at(-1));
  const read=async file=>{const value=await api({action:'read',path:file.path,expectedHash:file.hash});return decode(value.data,file.path.split('/').at(-1));};
  async function importFile(file,entry){
   onProgress(`Reading Desktop material: ${file.path}…`);
   // Preserve every file type; extraction reports formats it cannot read.
   const blob=await read(file),plain=/\.(md|txt|csv)$/i.test(file.path),name=file.path.split('/').at(-1);
   const sourceKey=entry?.sourceKey||'desktop:'+crypto.randomUUID();
   const provenance=initial.get(sourceKey);
   await saveMaterial({url:provenance?.url||'',fileUrl:provenance?.fileUrl||'',courseKey,sourceKey,title:name,fileName:name,path:file.path,kind:'local',blob,text:plain?await blob.text():'',textExtracted:plain,mime:blob.type,retrievedAt:new Date().toISOString(),coverage:'Local course source; manage materials in Uni Hub.',...(entry?.excerptKey?{replacesSourceKey:entry.excerptKey}:{})},{restoreVersion:true});
   const version=(await readMaterial(courseKey,sourceKey)).versions.at(-1);
   const registered=await api({action:'register',path:file.path,expectedHash:file.hash,sourceKey,versionId:version.id,...(entry?.excerptKey?{excerptKey:entry.excerptKey}:{})});
   await finishStaging(courseKey,sourceKey,version,registered.entry);
   return version;
  }
  // Pull edits before pushing browser changes. A matching hash also detects a rename.
  const claimed=new Set();
  for(const [entryIndex,entry] of entries.entries()){
   onProgress(`Comparing Desktop material ${entryIndex+1} of ${entries.length}: ${entry.path}`);
   if(deleted.has(entry.sourceKey)||(entry.excerptKey&&deleted.has(entry.excerptKey))){claimed.add(entry.path);continue;}
   let file=files.find(f=>f.path===entry.path),moved=false;
   if(!file){
    const renamed=files.filter(f=>f.hash===entry.fileHash&&!claimed.has(f.path)&&!entries.some(e=>e.path===f.path));
    if(renamed.length===1){moved=true;file=renamed[0];await api({action:'register',path:file.path,expectedHash:file.hash,sourceKey:entry.sourceKey,versionId:entry.versionId,...(entry.excerptKey?{excerptKey:entry.excerptKey}:{})});entry.path=file.path;}
   }
   if(!file){hidden.push(entry.sourceKey);continue;}
   claimed.add(file.path);
   const known=initial.get(entry.sourceKey);
   if(file.hash!==entry.fileHash||!known||(known.id===entry.versionId&&moved&&known.storage!==DESKTOP)){
    const browser=initial.get(entry.sourceKey);
    if(browser&&browser.id!==entry.versionId&&file.hash!==entry.fileHash){
     // Save the browser change under a new filename before importing the Desktop edit.
     const original=browser.fileId?await readMaterialFile(browser.fileId):new Blob([materialMarkdown(browser)],{type:'text/markdown'});
     if(original){const ext=entry.path.match(/\.[^.\/]+$/)?.[0]||'.md',name=entry.path.slice(0,-ext.length)+` (browser conflict ${browser.id.slice(0,8)})`+ext;
      await api({action:'write',path:name,expectedHash:null,data:await encode(original),sourceKey:'conflict:'+browser.id,versionId:browser.id});warnings.push(`${entry.path}: both edits were kept; review the browser conflict copy.`);}
    }
    const version=await importFile(file,entry);if(version){entry.versionId=version.id;entry.fileHash=file.hash;}
   }
  }
  for(const file of files)if(!claimed.has(file.path)&&!entries.some(e=>e.path===file.path))await importFile(file,null);
  if(scanDirty)snapshot=await api({action:'scan'});entries=snapshot.entries;files=snapshot.files;
  materials=await listMaterials(courseKey);sources=await readSources(courseKey);
  const candidates=mergeBrainItems(materials,sources.items,courseKey,[...hidden,...deleted]);
  for(const [candidateIndex,item] of candidates.entries()){
   const v=item.versions.at(-1);if(!v)continue;
   onProgress(`Syncing original ${candidateIndex+1} of ${candidates.length}: ${v.fileName||v.title}`);
   const excerpt=!v.fileId&&!materials.some(i=>i.sourceKey===item.sourceKey),sourceKey=excerpt?'desktop-excerpt:'+item.sourceKey:item.sourceKey;
   const entry=entries.find(e=>e.sourceKey===sourceKey);
   if(entry&&!files.some(f=>f.path===entry.path)){hidden.push(sourceKey);continue;}
   if(entry?.versionId===v.id){
    if(v.storage===STAGING){
     const verified=await api({action:'verify-source',sourceKey,versionId:v.id,expectedHash:v.fileHash});
     if(verified.exists)await finishStaging(courseKey,sourceKey,v,entry);
    }
    continue;
   }
   if(v.storage===DESKTOP){warnings.push(v.title+' · Desktop registration missing. Restore the original and refresh.');continue;}
   const blob=v.fileId?await readMaterialFile(v.fileId):new Blob([materialMarkdown(v)],{type:'text/markdown'});
   if(!blob){warnings.push(`${v.title}: the saved original is unavailable.`);continue;}
   if(blob.size>100*1024*1024){warnings.push(`${v.title}: exceeds the Desktop sync limit of 100 MB.`);continue;}
   const suffix=(await digest(new TextEncoder().encode(sourceKey))).slice(0,8);
   const original=clean(v.fileName||v.title),name=v.fileId?original:(original.replace(/\.(md|txt)$/i,'')+'.md');
   const ext=name.match(/\.[^.]+$/)?.[0]||'',stem=ext?name.slice(0,-ext.length):name;
   let relative=entry?.path||`${clean(materialCategory(v))}/${stem} [${suffix}]${ext}`;
   if(!entry&&files.some(f=>f.path===relative))relative=`${clean(materialCategory(v))}/${stem} [${suffix}-${crypto.randomUUID().slice(0,8)}]${ext}`;
   const current=entry?files.find(f=>f.path===relative):null;
   const written=await api({action:'write',path:relative,contentHash:v.fileHash,expectedHash:current?.hash||null,data:await encode(blob),sourceKey,versionId:v.id,...(excerpt?{excerptKey:item.sourceKey}:v.replacesSourceKey?{excerptKey:v.replacesSourceKey}:{})});
   await finishStaging(courseKey,sourceKey,v,written.entry);
  }
  onProgress('Verifying the synced Desktop library…');
  if(scanDirty)snapshot=await api({action:'scan'});
  // Keep indexed text available for Desktop-only sources. A fresh build still requires the original.
  const missingEntries=snapshot.entries.filter(e=>!snapshot.files.some(f=>f.path===e.path));
  hidden=missingEntries.filter(e=>initial.get(e.sourceKey)?.storage!==DESKTOP).map(e=>e.sourceKey);
  for(const entry of missingEntries)if(!deleted.has(entry.sourceKey)&&!deleted.has(entry.excerptKey))warnings.push(`${entry.path}: original missing. Restore the file and refresh Brain to open the original again.`);
  const state={folder:snapshot.folder,hidden:[...new Set(hidden)],missing:missingEntries.filter(e=>!deleted.has(e.sourceKey)&&!deleted.has(e.excerptKey)).map(e=>({sourceKey:e.excerptKey||e.sourceKey,path:e.path})),warnings:[...new Set([...warnings,...snapshot.warnings])],syncedAt:new Date().toISOString()};
  await chrome.storage.local.set({[stateKey(courseKey)]:state});
  window.dispatchEvent(new CustomEvent('tutor-brain-updated',{detail:{courseKey}}));
  return state;
 });
}
export async function syncAllDesktopBrains(bridgeKey){
 const library=await readLibrary();const errors=[];
 for(const course of library.courses){try{await syncDesktopBrain(course.courseKey,bridgeKey);}catch(error){errors.push(`${course.name}: ${error.message}`);}}
 return errors;
}

export async function updateBrainContents(courseKey,client){
 return navigator.locks.request('uni-hub-inventory:'+courseKey,async()=>{
  const items=await courseBrainItems(courseKey),active=await getBrainRecord(courseKey,'active','current'),build=active?await getBrainRecord(courseKey,'build',active.id):null,selection=await getBrainRecord(courseKey,'selection','current');
  const selected=selection?new Set(Array.isArray(selection)?selection:items.filter(i=>selection.selected.includes(i.sourceKey)||!selection.known.includes(i.sourceKey)).map(i=>i.sourceKey)):undefined;
  const inventory=brainContents(courseKey,items,build,{selected});
  await client.folder({action:'derived-inventory',content:brainContentsText(inventory)});
 });
}

import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import fs from 'node:fs/promises';
import {constants} from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import crypto from 'node:crypto';
const ROOT=path.join(os.homedir(),'Desktop','Uni Hub Brains');
const MAX=100*1024*1024,EXT=/\.(pdf|pptx|docx|epub|txt|md|csv|png|jpe?g|webp)$/i;
const hash=data=>crypto.createHash('sha256').update(data).digest('hex');
const safe=name=>String(name||'Course').normalize('NFC').replace(/[\x00-\x1f/\\:]/g,'-').replace(/^\.+/,'').trim().slice(0,120)||'Course';
const missing=error=>error.code==='ENOENT';
async function stat(file){try{return await fs.lstat(file);}catch(e){if(missing(e))return null;throw e;}}
async function directory(dir,create=false){
 const value=await stat(dir);
 if(!value){if(!create)return false;await fs.mkdir(dir,{mode:0o700});return true;}
 if(value.isSymbolicLink()||!value.isDirectory())throw Error('Brain folders must be ordinary folders, not links.');return true;
}
async function courseFolder(key,name,create){
 if(!/^[1-9][0-9]{0,17}$/.test(key))throw Error('Invalid course.');
 await directory(path.dirname(ROOT));if(!await directory(ROOT,create))return null;
 const suffix=` [${key}]`,names=(await fs.readdir(ROOT)).filter(n=>n.endsWith(suffix));
 if(names.length>1)throw Error('More than one Desktop folder matches this course. Keep one course folder.');
 const dir=path.join(ROOT,names[0]||safe(name)+suffix);
 return await directory(dir,create)?dir:null;
}
async function locate(dir,relative,create=false){
 if(typeof relative!=='string'||!relative||relative.length>600||relative.includes('\\')||relative.split('/').some(p=>!p||p==='.'||p==='..'||p.startsWith('.'))||path.isAbsolute(relative))throw Error('Invalid source filename.');
 const parts=relative.split('/');let parent=dir;
 for(const part of parts.slice(0,-1)){parent=path.join(parent,part);if(!await directory(parent,create))return null;}
 const dest=path.join(parent,parts.at(-1)),value=await stat(dest);
 if(value&&(value.isSymbolicLink()||!value.isFile()))throw Error('Source must be an ordinary file, not a link.');
 return dest;
}
async function contents(file){
 const value=await stat(file);if(!value)return null;
 if(!value.isFile()||value.isSymbolicLink()||value.size>MAX)throw Error('Source is not a regular file of 100 MB or less.');
 const handle=await fs.open(file,constants.O_RDONLY|constants.O_NOFOLLOW);
 try{const value=await handle.stat();if(value.size>MAX)throw Error('Source exceeds 100 MB.');return await handle.readFile();}finally{await handle.close();}
}
async function manifest(dir){
 const file=path.join(dir,'.unihub-index.json'),data=await contents(file);
 if(!data)return {version:1,entries:[]};
 const value=JSON.parse(data.toString('utf8'));if(value.version!==1||!Array.isArray(value.entries))throw Error('Desktop library index is unreadable. Originals were not changed.');return value;
}
async function atomic(file,data){
 const old=await stat(file);if(old&&(old.isSymbolicLink()||!old.isFile()))throw Error('Refusing to replace a linked file.');
 const tmp=path.join(path.dirname(file),`.unihub-${crypto.randomUUID()}.tmp`);
 try{await fs.writeFile(tmp,data,{flag:'wx',mode:0o600});await fs.rename(tmp,file);}finally{await fs.unlink(tmp).catch(()=>{});}
}
async function saveIndex(dir,value){await atomic(path.join(dir,'.unihub-index.json'),JSON.stringify(value,null,2));}
const signature=value=>[value.dev,value.ino,value.size,value.mtimeNs,value.ctimeNs].map(String).join(':');
async function scan(dir,onProgress){
 const files=[],warnings=[],unreadable=[];
 const cachePath=path.join(dir,'.unihub-scan-hashes.json');let cached={version:1,files:{}},cacheChanged=false;
 try{const bytes=await contents(cachePath),value=bytes?JSON.parse(bytes.toString('utf8')):null;if(value?.version===1&&value.files&&typeof value.files==='object')cached=value;}catch{/* An unavailable cache never substitutes for reading an original. */}
 const nextCache={version:1,files:{}};
 async function visit(relative='',depth=0){
  if(depth>8){warnings.push('Folders deeper than eight levels were skipped.');return;}
  const parent=relative?await locate(dir,relative+'/placeholder'):dir;if(!parent)return;
  const current=relative?path.dirname(parent):dir;
  for(const entry of await fs.readdir(current,{withFileTypes:true})){
   if(entry.name.startsWith('.'))continue;
   if(!relative&&entry.name==='Brain'&&await contents(path.join(current,'Brain','.unihub-generated')))continue;
   const name=relative?relative+'/'+entry.name:entry.name;
   if(entry.isSymbolicLink()){warnings.push(`${name}: linked file/folder skipped.`);continue;}
   if(entry.isDirectory()){await visit(name,depth+1);continue;}
   if(!entry.isFile())continue;
   if(!EXT.test(entry.name))warnings.push(`${name}: unsupported search format, kept on Desktop.`);
   if(files.length>=3000)throw Error('Too many files in this course folder.');
   onProgress({phase:'checking-original',path:name,files:files.length});
   try{
    const file=await locate(dir,name),before=await fs.lstat(file,{bigint:true});
    if(!before.isFile()||before.isSymbolicLink()||before.size>BigInt(MAX))throw Error('Source is not a regular file of 100 MB or less.');
    const stamp=signature(before),old=cached.files[name];
    let fileHash;
    if(old?.signature===stamp&&/^[a-f0-9]{64}$/.test(old.hash))fileHash=old.hash;
    else{
     onProgress({phase:'reading-original',path:name,files:files.length});
     const data=await contents(file);if(!data)throw Error('Original disappeared during scan. Resume after restoring it.');
     onProgress({phase:'hashing-original',path:name,files:files.length,bytes:data.length});fileHash=hash(data);
     const after=await fs.lstat(file,{bigint:true});if(signature(after)!==stamp)throw Error('Original changed while being read. Resume to scan the current file.');
     cacheChanged=true;
    }
    nextCache.files[name]={signature:stamp,hash:fileHash};files.push({path:name,size:Number(before.size),hash:fileHash});
   }catch(e){unreadable.push(name);warnings.push(`${name}: ${e.message}`);}
  }
 }
 await visit();
 if(cacheChanged||Object.keys(cached.files).length!==files.length)try{await atomic(cachePath,JSON.stringify(nextCache));}catch{/* Hash caching cannot fail a successful original scan. */}
 return {files,warnings,unreadable};
}
async function pruneEmptyFolders(dir,courseRoot=true){
 let hasFiles=false;
 for(const entry of await fs.readdir(dir,{withFileTypes:true})){
  if(entry.name==='.unihub-index.json')continue;
  if(courseRoot&&entry.name==='.unihub-scan-hashes.json'&&entry.isFile())continue;
  const file=path.join(dir,entry.name);
  if(entry.isDirectory()&&!entry.isSymbolicLink()&&!entry.name.startsWith('.')){
   if(await pruneEmptyFolders(file,false))hasFiles=true;
  }else hasFiles=true;
 }
 if(!hasFiles){
  if((await manifest(dir)).entries.length)return true;
  if(courseRoot){
   const cache=path.join(dir,'.unihub-scan-hashes.json'),entry=await stat(cache);
   if(entry?.isFile()&&!entry.isSymbolicLink())await fs.unlink(cache);
  }
  const indexFile=path.join(dir,'.unihub-index.json');
  const value=await stat(indexFile);if(value?.isFile()&&!value.isSymbolicLink())await fs.unlink(indexFile);
  await fs.rmdir(dir);return false;
 }
 return true;
}
export async function openBrainRoot({open=promisify(execFile)}={}){
 await directory(path.dirname(ROOT));await directory(ROOT,true);
 await open('/usr/bin/open',['-a','Finder',ROOT],{timeout:10000,maxBuffer:4096});
 return {opened:true};
}
export async function brainFolderAction(body,{onProgress=()=>{}}={}){
 const {courseKey,courseName,action}=body;
 onProgress({phase:'locating-course-folder',action});
 const dir=await courseFolder(courseKey,courseName,action==='write'||action==='derived-write'||action==='derived-publish'||action==='derived-inventory');
 if(action==='archive-builds')return archiveBuilds(dir,courseKey);
 if(action==='reveal'){
  if(!dir)throw Error('This course folder is no longer available locally.');
  await promisify(execFile)('/usr/bin/open',['-R',dir],{timeout:10000,maxBuffer:4096});
  return {revealed:true};
 }
 if(typeof action==='string'&&action.startsWith('derived-'))return derivedAction(dir,body);
 if(!dir)return {folder:null,entries:[],files:[],warnings:[]};
 onProgress({phase:'reading-desktop-index',action});const index=await manifest(dir);
 if(action==='catalogue'){
  // Rebuilds check only the selected registrations. Rehash a file when its
  // filesystem identity or timestamps changed since our verified write.
  if(body.checkVersions){
   const selected=new Set(body.checkVersions);
   for(const entry of index.entries){
    if(!selected.has(entry.versionId))continue;
    const file=await locate(dir,entry.path);
    const stamp=file&&await fs.lstat(file,{bigint:true}).catch(e=>{if(!missing(e))throw e;});
    if(!stamp)throw Error(entry.path+' is missing. Restore the original and refresh Brain.');
    if(signature(stamp)!==entry.stamp){
     const data=await contents(file);
     if(!data||hash(data)!==entry.fileHash)throw Error(entry.path+' changed. Refresh Brain before building.');
    }
   }
  }
  return {folder:dir,entries:index.entries};
 }
 if(action==='read-source'||action==='verify-source'){
  const entry=index.entries.find(e=>e.sourceKey===body.sourceKey&&e.versionId===body.versionId);
  if(!entry&&action==='read-source'&&body.allowHistory===true){
   const prior=index.history?.find(e=>e.sourceKey===body.sourceKey&&e.versionId===body.versionId&&e.fileHash===body.expectedHash);
   if(!prior||!/^[a-f0-9]{64}$/.test(prior.fileHash)||!/^\.[^/\\]*$|^$/.test(prior.extension))throw Error('This saved revision is unavailable. Restore the original to view this citation.');
   const history=path.join(dir,'.unihub-history');
   const data=await directory(history)&&await contents(path.join(history,prior.fileHash+prior.extension));
   if(!data||hash(data)!==prior.fileHash)throw Error('This archived revision is missing or changed.');
   return {exists:true,hash:prior.fileHash,data:data.toString('base64')};
  }
  if(!entry)throw Error('This original version is not registered locally. Finish adding it to Brain first.');
  if(body.expectedHash&&body.expectedHash!==entry.fileHash)throw Error('The registered original changed during this build.');
  const file=await locate(dir,entry.path),data=file?await contents(file):null;
  if(!data){if(action==='verify-source')return {exists:false,path:entry.path};throw Error('The local original is missing. Restore it before resuming Brain.');}
  const fileHash=hash(data);
  if(fileHash!==entry.fileHash)throw Error('The local original changed. Import its updated version before resuming Brain; saved analysis is retained.');
  return {exists:true,size:data.length,...(action==='read-source'?{data:data.toString('base64')}:{}),hash:fileHash,path:entry.path};
 }
 if(action==='scan'){onProgress({phase:'checking-folders',action});if(!await pruneEmptyFolders(dir))return {folder:null,entries:[],files:[],warnings:[]};return {folder:dir,entries:index.entries,...await scan(dir,onProgress)};}
 if(!['read','write','register','trash'].includes(action))throw Error('Unsupported Desktop library action.');
 const file=await locate(dir,body.path,action==='write');if(!file)throw Error('Desktop source is missing.');
 if(action!=='read'&&(typeof body.sourceKey!=='string'||body.sourceKey.length>2000||typeof body.versionId!=='string'))throw Error('Invalid source identity.');
 onProgress({phase:'reading-desktop-file',action,path:body.path});
 const current=await contents(file),currentHash=current?hash(current):null;
 if(action==='read'){
  if(!current||currentHash!==body.expectedHash)throw Error('Desktop file changed during sync. Sync again.');
  return {data:current.toString('base64'),hash:currentHash};
 }
 if(action==='trash'){
  const entry=index.entries.find(e=>e.sourceKey===body.sourceKey&&e.path===body.path);
  if(!entry)throw Error('This Desktop material is not registered to the deleted source.');
  if(!current)return {folder:dir,archived:true};
  if(currentHash!==body.expectedHash)throw Error('Desktop file changed during deletion. Refresh Brain again.');
  const archiveRoot=path.join(ROOT,'.unihub-trash');await directory(archiveRoot,true);
  const trash=path.join(archiveRoot,courseKey);await directory(trash,true);
  const destination=path.join(trash,crypto.randomUUID()+'-'+path.basename(file));
  await fs.rename(file,destination);
  index.entries=index.entries.filter(e=>e.sourceKey!==body.sourceKey);await saveIndex(dir,index);
  const remains=await pruneEmptyFolders(dir);
  return {folder:remains?dir:null,archived:true};
 }
 if(action==='write'){
  // A bulk import reuses its catalogue between writes. Reject a concurrent
  // registration change even if the old destination is now empty.
  if(Object.hasOwn(body,'expectedRegistration')){
   const actual=index.entries.find(e=>e.sourceKey===body.sourceKey),expected=body.expectedRegistration;
   if(Boolean(actual)!==Boolean(expected)||actual&&['path','versionId','fileHash'].some(k=>actual[k]!==expected[k]))throw Error('The Desktop registration changed during collection. Finish local save again.');
  }
  if(currentHash!==body.expectedHash)throw Error('Desktop file changed during sync. Neither version was overwritten; sync again.');
  if(typeof body.data!=='string')throw Error('Source upload is missing its encoded file contents.');
  // Base64 takes four characters for every three original bytes, including padding.
  if(body.data.length>4*Math.ceil(MAX/3))throw Error('Source exceeds the 100 MB file limit.');
  const data=Buffer.from(body.data,'base64');
  if(data.length>MAX)throw Error('Source exceeds the 100 MB file limit.');
  if(data.toString('base64')!==body.data)throw Error('Source upload has invalid file encoding. Retry syncing this material.');
  // Preserve the exact revision referenced by older citations.
  const latest=await contents(file);
  if((latest?hash(latest):null)!==body.expectedHash)throw Error('Desktop file changed during sync. Sync again.');
  if(body.contentHash&&hash(data)!==body.contentHash)throw Error('The transfer does not match the downloaded file. The previous original is unchanged.');
  if(latest){
   const history=path.join(dir,'.unihub-history');await directory(history,true);
   const backup=path.join(history,hash(latest)+path.extname(file));
   try{await fs.writeFile(backup,latest,{flag:'wx',mode:0o600});}catch(error){if(error.code!=='EEXIST')throw error;}
   const prior=index.entries.find(e=>e.path===body.path&&e.fileHash===currentHash);
   if(prior){
    const archived=await contents(backup);
    if(!archived||hash(archived)!==currentHash)throw Error('Could not verify the previous Desktop revision.');
    index.history??=[];
    if(!index.history.some(e=>e.sourceKey===prior.sourceKey&&e.versionId===prior.versionId))
     index.history.push({sourceKey:prior.sourceKey,versionId:prior.versionId,fileHash:currentHash,extension:path.extname(file)});
   }
  }
  await atomic(file,data);
  if(body.contentHash){
   const written=await contents(file);
   if(!written||hash(written)!==body.contentHash)throw Error('Desktop write verification failed. The staged file is retained.');
  }
  body.expectedHash=body.contentHash||hash(data);
 }else if(currentHash!==body.expectedHash)throw Error('Desktop file changed during sync. Sync again.');
 const entry={path:body.path,sourceKey:body.sourceKey,versionId:body.versionId,fileHash:body.expectedHash,stamp:signature(await fs.lstat(file,{bigint:true})),...(body.excerptKey?{excerptKey:String(body.excerptKey)}:{})};
 index.entries=index.entries.filter(e=>e.path!==body.path&&e.sourceKey!==body.sourceKey);index.entries.push(entry);await saveIndex(dir,index);
 return {folder:dir,entry};
}

// Only move generated exports under an owned Brain folder. Never move the
// course folder itself, shared study data, or any path supplied by the caller.
async function checkExportFiles(dir,level=0){
 const known=/^(?:state\.json|Overview\.md|Brain-contents\.txt|Coordinator\.(?:json|md)|(?:Token-usage|Course-understanding|Original-verification|Evidence-index|Exam-coverage|Exam-questions|Exam-map)\.json)$/;
 for(const entry of await fs.readdir(dir,{withFileTypes:true})){
  if(entry.isFile()&&(entry.name==='.DS_Store'||level===0&&known.test(entry.name)||level===2&&/^[a-zA-Z0-9_-]+\.md$/.test(entry.name)))continue;
  if(entry.isDirectory()&&(level===0&&entry.name==='Knowledge'||level===1&&/^(entries|roles|topics|weeks)$/.test(entry.name))){
   await checkExportFiles(path.join(dir,entry.name),level+1);
   continue;
  }
  throw Error('A build contains an unexpected file or link. Desktop files kept.');
 }
}
async function archiveBuilds(dir,courseKey){
 const empty={archived:true,moved:0};
 if(!dir)return empty;
 const root=path.join(dir,'Brain');
 if(!await directory(root))return empty;
 const marker=await contents(path.join(root,'.unihub-generated'));
 if(marker?.toString()!=='Uni Hub generated knowledge v1')throw Error('This Brain folder is not owned by Uni Hub.');
 const names=[];
 const builds=path.join(root,'builds');
 if(await directory(builds)){
  for(const entry of await fs.readdir(builds,{withFileTypes:true})){
   if(entry.name==='.DS_Store'&&entry.isFile())continue;
   if(!entry.isDirectory()||!/^[-a-zA-Z0-9_]{1,100}$/.test(entry.name))throw Error('Unexpected item in generated builds. Desktop files kept.');
   await checkExportFiles(path.join(builds,entry.name));
   const state=await contents(await locate(root,'builds/'+entry.name+'/state.json'));
   if(state){
    const value=JSON.parse(state);
    if(value.courseKey!==courseKey||value.id!==entry.name)throw Error('Build ownership mismatch. Desktop files kept.');
   }else if(!await contents(await locate(root,'builds/'+entry.name+'/Overview.md')))throw Error('Unrecognized build folder. Desktop files kept.');
  }
  names.push('builds');
 }
 const expected={
  'course-map.json':text=>{const m=JSON.parse(text);return m.version===1&&m.path==='builds/'+m.activeBuild;},
  'Overview.md':text=>text.startsWith('# Course Brain\n\n[Open the active knowledge and topic guides](builds/'),
  'Brain-contents.txt':text=>text.startsWith('Brain contents\nCourse: '+courseKey+'\nActive build: ')
 };
 for(const [name,owned] of Object.entries(expected)){
  const data=await contents(await locate(root,name));
  if(!data)continue;
  if(!owned(data.toString()))throw Error('Unexpected Desktop file '+name+'. Files kept.');
  names.push(name);
 }
 if(!names.length)return empty;
 const registered=await manifest(dir);
 if(registered.entries.some(e=>names.some(n=>e.path==='Brain/'+n||e.path?.startsWith('Brain/'+n+'/'))))throw Error('A registered original is inside generated files. Desktop files kept.');
 const trash=path.join(ROOT,'.unihub-trash'),courseTrash=path.join(trash,courseKey);
 await directory(trash,true);await directory(courseTrash,true);
 const destination=path.join(courseTrash,'Brain-'+crypto.randomUUID());
 await fs.mkdir(destination,{mode:0o700});
 const moved=[];
 try{
  for(const name of names){
   await fs.rename(path.join(root,name),path.join(destination,name));
   moved.push(name);
  }
 }catch(error){
  for(const name of moved.reverse()){
   const original=path.join(root,name);
   if(!await stat(original))await fs.rename(path.join(destination,name),original);
  }
  throw error;
 }
 return {archived:true,moved:moved.length};
}

// Generated knowledge is kept out of the original-material scan and index.
async function derivedAction(dir,body){
 if(!dir)throw Error('Course folder is unavailable.');
 const root=path.join(dir,'Brain'),marker=path.join(root,'.unihub-generated');
 const exists=await stat(root);
 if(exists&&!await contents(marker))throw Error('An existing Brain folder is not owned by Uni Hub. Rename it before building generated knowledge.');
 await directory(root,true);
 if(!exists)await atomic(marker,'Uni Hub generated knowledge v1');
 if(body.action==='derived-inventory'){
  if(typeof body.content!=='string'||Buffer.byteLength(body.content)>20*1024*1024)throw Error('Invalid Brain contents.');
  await atomic(await locate(root,'Brain-contents.txt',true),body.content);
  return {saved:true,folder:root};
 }
 if(body.action==='derived-write'){
  if(typeof body.path!=='string'||! /^(builds|Conversations|Study)\/[a-zA-Z0-9_-]+\/[a-zA-Z0-9_\/-]+\.(json|md|txt)$/.test(body.path))throw Error('Invalid generated knowledge path.');
  if(typeof body.content!=='string'||Buffer.byteLength(body.content)>20*1024*1024)throw Error('Generated knowledge exceeds 20 MB.');
  const file=await locate(root,body.path,true),old=await contents(file);
  if(old&&old.toString('utf8')!==body.content)throw Error('This generated revision already exists. Create a new revision.');
  if(!old)await atomic(file,body.content);
  return {saved:true,folder:root};
 }
 if(body.action==='derived-study-publish'){
  if(!/^[a-f0-9]{64}$/.test(body.revision))throw Error('Invalid study revision.');
  const source=await locate(root,`Study/${body.revision}/state.json`),data=source?await contents(source):null;
  if(!data||JSON.parse(data).courseKey!==body.courseKey)throw Error('Study snapshot is incomplete.');
  for(const name of ['Progress','Homework','Exam-Preparation','Preferences']){
   const file=await locate(root,`Study/${body.revision}/${name}.md`),text=file?await contents(file):null;
   if(!text)throw Error('Study snapshot is incomplete.');
   await atomic(await locate(root,`Study/${name}.md`,true),text.toString('utf8').replaceAll('../../Conversations/','../Conversations/'));
  }
  await atomic(await locate(root,'Study/current.json',true),data);return {published:true};
 }
 if(body.action==='derived-publish'){
  if(!/^[a-zA-Z0-9_-]{1,100}$/.test(body.buildId))throw Error('Invalid build.');
  const file=await locate(root,`builds/${body.buildId}/state.json`),state=file?await contents(file):null;
  if(!state)throw Error('Build is incomplete. Previous Brain remains active.');
  const parsed=JSON.parse(state);if(parsed.status!=='complete'||parsed.courseKey!==body.courseKey||parsed.id!==body.buildId)throw Error('Invalid completed build.');
  await atomic(path.join(root,'course-map.json'),JSON.stringify({version:1,activeBuild:body.buildId,path:`builds/${body.buildId}`,map:parsed.map},null,2));
  await atomic(path.join(root,'Overview.md'),`# Course Brain\n\n[Open the active knowledge and topic guides](builds/${body.buildId}/Overview.md)\n\n[Brain contents](Brain-contents.txt)\n\n[Study progress](Study/Progress.md) · [Homework](Study/Homework.md) · [Exam preparation](Study/Exam-Preparation.md) · [Preferences](Study/Preferences.md)\n\nPrevious builds and original materials are retained.\n`);
  return {published:true,folder:root};
 }
 throw Error('Unsupported generated knowledge action.');
}

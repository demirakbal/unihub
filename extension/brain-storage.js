import {desktopRef,fileRecord,materialKeys,readMaterial,migrateApprovedCopy} from './material-store.js';
import {DESKTOP,STAGING,fileDigest,localRead} from './desktop-originals.js';
import {readLibrary} from './library.js';
import {confirmDialog} from './confirm-dialog.js';

export function storageTotals(rows){
 const verified=rows.filter(r=>r.status==='verified');
 return {count:verified.length,bytes:verified.reduce((n,r)=>n+r.size,0)};
}

// A filename, manifest hash or remembered result cannot prove disk contents.
// Exclude older versions and shared records from the reclaimable total.
export async function auditOriginals({keys=materialKeys,item=readMaterial,get=fileRecord,read=localRead,onProgress=()=>{}}={}){
 const rows=[],owners=new Map();
 for(const [courseKey,sourceKey] of await keys()){
  const source=await item(courseKey,sourceKey);
  for(const v of source?.versions||[]){
   if(!v.fileId)continue;
   owners.set(v.fileId,(owners.get(v.fileId)||0)+1);
   rows.push({courseKey,sourceKey,title:v.fileName||v.title,id:v.id,fileId:v.fileId,versionHash:v.hash,
    mime:v.mime,size:v.size,storage:v.storage,current:v===source.versions.at(-1)});
  }
 }
 for(const [i,row] of rows.entries()){
  const {courseKey,sourceKey,fileId,id:versionId}=row;
  onProgress(i+1,rows.length);
  try{
   if(owners.get(fileId)!==1){row.status='Shared file record kept';continue;}
   const original=await get(fileId);
   if(original?.kind===STAGING){row.status='Pending local save';continue;}
   if(original?.kind===DESKTOP){
    if(!row.current){row.status='Previous Desktop revision';continue;}
    const disk=await read({action:'verify-source',courseKey,sourceKey,versionId,expectedHash:original.hash});
    row.status=disk.exists&&disk.hash===original.hash&&disk.size===original.size?'Desktop only':'Desktop original unavailable';
    continue;
   }
   if(!(original instanceof Blob)){row.status='Browser file missing';continue;}
   if(!row.current){row.status='Earlier browser version kept';continue;}
   if(original.size!==row.size||row.storage){row.status='Browser metadata mismatch';continue;}
   const hash=await fileDigest(original);
   const disk=await read({action:'verify-source',courseKey,sourceKey,versionId,expectedHash:hash});
   if(!disk.exists||!disk.path||disk.hash!==hash||disk.size!==original.size){row.status='Missing or different Desktop file';continue;}
   row.ref=desktopRef(courseKey,sourceKey,{...row,hash:row.versionHash},hash);
   row.path=disk.path;row.status='verified';
  }catch(error){row.status='Kept · '+error.message;}
 }
 return rows;
}

const bytes=n=>n.toLocaleString()+' bytes';
export function mountStorageReview(dialog){
 const el=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
 const check=el('button','Check storage'),status=el('p',''),results=el('div','');
 check.type='button';status.setAttribute('role','status');results.className='brain-storage-results';
 dialog.append(el('h3','Brain storage'),el('p','Compare browser files with Desktop originals on this Mac. Checking makes no changes.'),check,status,results);
 check.onclick=async()=>{
  check.disabled=true;results.replaceChildren();status.textContent='Checking saved versions…';
  try{
   const names=new Map((await readLibrary()).courses.map(c=>[c.courseKey,c.name]));
   let key;
   const rows=await auditOriginals({
    onProgress:(i,n)=>{status.textContent='Checking file '+i+' of '+n+'…';},
    read:async body=>{
     key??=(await import('./brain-client.js')).connectBrain({localOnly:true});
     return localRead(body,{bridgeKey:await key});
    }
   });
   const summary=()=>{
    const {count,bytes:total}=storageTotals(rows);
    status.textContent=rows.length?`${bytes(total)} in ${count} verified browser copies. Actual disk space freed may vary.`:'No saved original files in this browser.';
   };
   summary();
   const courses=new Map();
   for(const row of rows){
    if(!courses.has(row.courseKey)){
     const section=el('details','');
     section.append(el('summary',names.get(row.courseKey)||'Course '+row.courseKey));
     courses.set(row.courseKey,section);results.append(section);
    }
    const line=el('div',''),label=el('strong',row.title),note=el('small',row.status);
    line.append(label,note);courses.get(row.courseKey).append(line);
    if(row.status!=='verified')continue;
    const review=el('button','Review browser copy');review.type='button';line.append(review);
    note.textContent=bytes(row.size)+' · Verified against '+row.path;
    review.onclick=async()=>{
     review.disabled=check.disabled=true;
     try{
      const changed=await migrateApprovedCopy(row,()=>confirmDialog({
       title:'Remove this browser copy?',
       message:`${row.title} · ${bytes(row.size)}. Keep the Desktop original at ${row.path}, extracted text, citations and notes. Opening the original will require the local helper and this file. This cannot be undone here.`,
       confirmLabel:'Remove browser copy'
      }));
      if(changed){row.status='Desktop only';note.textContent=row.status;review.remove();summary();}
     }catch(error){row.status='Kept';note.textContent='Check again · '+error.message;review.remove();summary();}
     finally{review.disabled=check.disabled=false;}
    };
   }
  }catch(error){status.textContent='Could not finish the storage check. '+error.message;}
  finally{check.disabled=false;}
 };
}

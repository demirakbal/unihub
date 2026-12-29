import {needsPdfRefresh} from './pdf-text.js';
import {readMaterial,readMaterialFile,saveExtraction} from './material-store.js';

// Foreground searches/builds can take a queued file immediately. Only wait if
// this exact version is already being parsed, including in another dashboard.
export async function extractSavedText(courseKey,sourceKey,version,{signal,retainVisualPages=false}={}){
 const {id,fileId}=version;
 return navigator.locks.request('uni-hub-text:'+id,{signal},async()=>{
  const item=await readMaterial(courseKey,sourceKey);
  const saved=item?.versions.find(v=>v.id===id&&v.fileId===fileId);
  if(!saved)throw Error('The saved original is no longer available.');
  if(saved.extraction&&!needsPdfRefresh(saved.extraction))return saved.extraction;
  signal?.throwIfAborted();
  const {extractDocument}=await import('./document-extractor.js');
  const blob=await readMaterialFile(fileId);
  const text=await extractDocument(blob,saved,{signal,retainVisualPages});
  signal?.throwIfAborted();
  return saveExtraction(courseKey,sourceKey,id,fileId,text);
 });
}

// Queue identifiers only. Local text extraction is optional during collection.
// Scans and unsupported content stay saved for explicit review at build time.
let tail=Promise.resolve();
const queued=new Map();
export function queueMaterialText(courseKey,sourceKey,version,{signal}={}){
 if(!version?.fileId||version.extraction||version.ocr||signal?.aborted)return;
 if(version.mime!=='application/pdf'&&!/\.(pdf|pptx|docx|epub|txt|md|csv|zip)$/i.test(version.fileName||version.title))return;
 const {id,fileId}=version;
 if(queued.has(id))return queued.get(id);
 const job=tail.then(async()=>{
  if(signal?.aborted)return false;
  try{
   await navigator.locks.request('uni-hub-background-text',{signal},()=>extractSavedText(courseKey,sourceKey,{id,fileId},{signal}));
   return true;
  }catch{return false;}
 }).finally(()=>queued.delete(id));
 queued.set(id,job);
 tail=job;
 return job;
}

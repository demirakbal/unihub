import {currentConnections,readCurrentNote} from './brain-course-layer.js';
import {renderVisual,visualFormat} from './visual-source.js';
import {readLearningMemory,updateLearningMemory,deleteLearningMemory} from './tutor-learning.js';
import {getBrainRecord} from './brain-state.js';
import {currentCoordinator} from './brain-coordinator.js';
import {terms} from './tutor-core.js';
export function courseDirectory(index){return [...index.documents.values()].map(({version:v})=>({documentId:v.id,sourceKey:v.sourceKey,title:v.fileName||v.title,path:v.path||'',url:v.fileUrl||v.url||'',links:v.links||[],visualAvailable:Boolean(visualFormat(v)),pages:Math.max(1,...[...(v.extraction?.segments||[]),...(v.ocr?.segments||[])].map(s=>s.page||s.slide||1))}));}
export function createCourseTools({index,evidence,courseKey,signal,strict=false}){
 let visualCount=0;
 const check=()=>signal?.throwIfAborted();
 function retain(p,doc,extra={}){
  const old=evidence.find(e=>e.versionId===doc.version.id&&e.page===p.page&&e.index===p.index&&Boolean(e.image)===Boolean(extra.image));
  if(old)return old;
  const {searchTerms,score,...passage}=p;
  const source={...passage,...extra,id:`S${evidence.length+1}`,versionId:doc.version.id,sourceKey:doc.version.sourceKey,courseKey,title:doc.version.title,savedAt:doc.version.savedAt};
  evidence.push(source);return source;
 }
 return async function perform(name,args){
  check();
  if(strict&&!['read_saved_page','read_saved_excerpt'].includes(name))throw Error('Only selected original pages are available.');
  if(name==='read_learning_memory')return {memories:await readLearningMemory(courseKey)};
  if(name==='update_learning_memory'){const value=await updateLearningMemory(courseKey,args);check();return {saved:value};}
  if(name==='delete_learning_memory')return deleteLearningMemory(courseKey,args.id);
  if(name==='read_brain_note'){
   if(typeof args.entryId!=='string'||args.entryId.length>100)throw Error('Choose a saved note ID.');
   const active=await getBrainRecord(courseKey,'active','current'),build=active?await getBrainRecord(courseKey,'build',active.id):null;check();
   return readCurrentNote(build,index,args.entryId);
  }
  if(name==='search_saved_materials'){
   if(typeof args.query!=='string'||!args.query.trim()||args.query.length>300)throw Error('Use a source query of up to 300 characters.');
   const tokens=terms(args.query);
   const active=await getBrainRecord(courseKey,'active','current'),build=active?await getBrainRecord(courseKey,'build',active.id):null;check();
   const coordinator=currentCoordinator(build,[...index.documents.values()].map(d=>d.version));
   const matched=coordinator.materials.map(m=>({m,score:tokens.reduce((n,t)=>n+Number(terms([m.title,m.path,m.purpose,...(m.weeks||[]),...(m.topics||[])].join(' ')).includes(t)),0)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,8).map(x=>x.m);
   const keys=new Set(matched.map(m=>m.sourceKey));
   for(const r of coordinator.relations)if(r.to&&r.basis==='saved URL'&&matched.some(m=>m.sourceKey===r.from||m.sourceKey===r.to)){keys.add(r.from);keys.add(r.to);}
   const documents=coordinator.materials.filter(m=>keys.has(m.sourceKey));
   const ranked=index.passages.map(p=>({p,score:tokens.reduce((n,t)=>n+Number(p.searchTerms.has(t))+(terms(p.title).includes(t)?2:0),0)+(keys.has(p.sourceKey)?1:0)})).filter(p=>p.score>0).sort((a,b)=>b.score-a.score).slice(0,6);
   const versions=[...index.documents.values()].map(d=>d.version);
   const connections=currentConnections(build?.courseLayer,build?.entries||[],versions,args.query);
   const notes=(build?.entries||[]).filter(e=>versions.some(v=>v.sourceKey===e.sourceKey&&v.id===e.versionId&&(v.path||'')===(e.sourcePath||''))).map(e=>({e,score:tokens.reduce((n,t)=>n+Number((e.title+' '+e.content).toLowerCase().includes(t)),0)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).slice(0,8).map(({e})=>({entryId:e.id,title:e.title,documentId:e.versionId,locations:e.locations,notice:'Use read_brain_note for full notes, read_saved_page for original evidence.'}));
   return {connections,notes,materials:documents.map(m=>({documentId:m.documentId,sourceKey:m.sourceKey,title:m.title,path:m.path,purpose:m.purpose,status:m.status})),links:coordinator.relations.filter(r=>keys.has(r.from)||keys.has(r.to)),sources:ranked.map(({p})=>{const doc=index.documents.get(p.versionId),source=retain({...p,text:p.text.slice(0,3500)},doc);return {id:source.id,documentId:doc.version.id,title:source.title,page:p.page,location:p.label,text:p.visualOnly?'Search hint only. Read the original page image before citing. '+source.text:source.text,visualAvailable:Boolean(visualFormat(doc.version))};})};
  }
  if(!['read_saved_page','read_saved_excerpt'].includes(name))throw Error('Unsupported course tool.');
  const offset=name==='read_saved_excerpt'?args.offset:0;
  if(!Number.isSafeInteger(offset)||offset<0)throw Error('Choose a nonnegative text offset returned by the previous original read.');
  const doc=index.documents.get(args.documentId);if(!doc)throw Error('Choose a document ID from this course directory.');
  if(!Number.isInteger(args.page)||args.page<1)throw Error('Choose a positive page number.');
  const segments=[...(doc.version.extraction?.segments||[]),...(doc.version.ocr?.segments||[])];
  const parts=segments.filter(s=>(s.page||s.slide||1)===args.page);
  const matches=index.passages.filter(p=>p.versionId===args.documentId&&(p.page===args.page||(!p.page&&args.page===1)));
  let text=parts.map(s=>s.text).filter(Boolean).join('\n')||(args.page===1?doc.version.text:'')||matches.map(p=>p.text).join('\n');
  if(offset&&offset>=text.length)throw Error('The requested offset is beyond the saved original text.');
  let visual={};
  if(args.visual||parts.some(s=>s.requiresVisual)){
   if(!visualFormat(doc.version))throw Error('This document has no supported original page image. Save a PDF export for slide diagrams.');
   if(visualCount>=4)throw Error('Four visual pages were already inspected this turn. Ask a follow-up for more.');
   visual=await renderVisual(doc.version,args.page,{signal});check();visualCount++;
  }else if(!text.trim())throw Error('No readable text on that saved page. Try visual inspection of its original.');
  const p={...(matches[0]||{}),page:args.page,index:`page-${args.page}-${offset}`,label:`Page ${args.page}${offset?' · text offset '+offset:''}`,text:text.slice(offset,offset+12000)||'Read the attached original page image.'};
  const source=retain(p,doc,visual);
  return {id:source.id,documentId:args.documentId,title:source.title,page:args.page,location:source.label,text:source.text,offset,totalCharacters:text.length,nextOffset:offset+12000<text.length?offset+12000:null,...(source.image?{image:source.image}:{})};
 };
}

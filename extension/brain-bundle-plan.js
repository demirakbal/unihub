import {relatedExamKey} from './brain-exam-groups.js';
export const BRAIN_WORK_MEMORY=256_000_000;
// Admission estimates include base64/copy overhead and rendered pages. They do
// not measure process RSS; an oversize original is admitted alone by the queue.
export function documentWorkWeight(d){
 const units=d.units||d.chunks?.flatMap(c=>c.units||[])||[];
 return 2_000_000+(d.bytes||d.v?.size||0)*4+units.filter(u=>u.page).length*1_000_000;
}
function eligible(d){
 if(d.unavailable||!d.units.length||d.units.some(u=>u.archivePath)||JSON.stringify(d.units).length>40000)return false;
 const type=d.metadata.type||d.v?.mime||'';
 if(type==='application/pdf')return Boolean(d.v?.fileId)&&d.units.every(u=>u.page)&&new Set(d.units.map(u=>u.page)).size<=8;
 return /^(text\/|application\/(json|xml|xhtml\+xml))/.test(type)&&!d.units.some(u=>u.page);
}
export function relatedDocumentGroups(documents,relations=[]){
 const ds=documents.filter(eligible),parents=new Map(ds.map(d=>[d.metadata.sourceKey,d.metadata.sourceKey]));
 const root=id=>{while(parents.get(id)!==id)id=parents.get(id);return id;};
 for(const r of relations)if(r.basis==='saved URL'&&parents.has(r.from)&&parents.has(r.to)){
  const a=ds.find(d=>d.metadata.sourceKey===r.from),b=ds.find(d=>d.metadata.sourceKey===r.to);
  if(!relatedExamKey(a)&&!relatedExamKey(b))parents.set(root(r.to),root(r.from));
 }
 const families=new Map();
 for(const d of ds){
  const exam=relatedExamKey(d),id=d.metadata.sourceKey,path=d.metadata.path||'';
  const family=exam?'exam:'+exam:/(^|\/)Course information\//i.test(path)?'course-information':'link:'+root(id);
  const list=families.get(family)||[];list.push(d);families.set(family,list);
 }
 const groups=[];
 for(const list of families.values()){
  let group=[],bytes=0,chars=0,output=0,files=0;
  const flush=()=>{if(group.length>1)groups.push(group);group=[];bytes=chars=output=files=0;};
  for(const d of list){
   const n=JSON.stringify(d.units).length,pdf=d.metadata.type==='application/pdf',pages=new Set(d.units.map(u=>u.page).filter(Boolean)).size;
   const predicted=1000+n*.5+pages*1000;
   if(group.length&&(group.length>=10||files+Number(pdf)>5||bytes+(d.bytes||0)>25000000||chars+n>40000||output+predicted>24000))flush();
   // Too large to bundle: leave it for the unchanged individual path.
   if(predicted>24000||(d.bytes||0)>25000000)continue;
   group.push(d);bytes+=d.bytes||0;chars+=n;output+=predicted;files+=Number(pdf);
  }
  flush();
 }
 return groups;
}

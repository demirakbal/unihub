// Source identity and explicit links survive summarization. Generated labels are annotations.
export const COORDINATOR_VERSION=2;
function urlKey(value){try{const u=new URL(value);if(!['https:','http:'].includes(u.protocol))return null;u.hash='';u.searchParams.delete('isCourseFile');u.searchParams.sort();return u.href;}catch{return null;}}
function filename(value){try{return decodeURIComponent(new URL(value).pathname.split('/').at(-1)).toLowerCase();}catch{return '';}}
export function materialInventory(items){
 return items.map(item=>{const v=item.versions.at(-1);return {sourceKey:item.sourceKey,versionId:v.id,title:v.fileName||v.title,fileName:v.fileName||'',path:v.path||'',type:v.mime||v.category||v.kind||'page text',url:v.url||'',fileUrl:v.fileUrl||'',reference:v.reference||'',links:v.links||[],description:(v.text||'').length<=2000?v.text||'':'',hasOriginal:Boolean(v.fileId)};});
}
export function sourceRelations(inventory){
 const urls=new Map(),names=new Map(),relations=[];
 const add=(map,key,id)=>{if(!key)return;if(!map.has(key))map.set(key,new Set());map.get(key).add(id);};
 for(const n of inventory){for(const u of [n.url,n.fileUrl,n.reference,n.sourceKey.startsWith('file:')?n.sourceKey.slice(5):''])add(urls,urlKey(u),n.sourceKey);if(n.fileName)add(names,n.fileName.toLowerCase(),n.sourceKey);}
 for(const n of inventory)for(const link of [...n.links,...(n.reference?[{url:n.reference,title:'Reference'}]:[])]){
  const key=urlKey(link.url);if(!key)continue;
  const exact=urls.get(key),byName=names.get(filename(link.url));
  // Older saved files lack fileUrl. Unique filename matches are marked candidates, never facts.
  const targets=exact?.size?exact:byName?.size===1?byName:new Set();
  if(!targets.size)relations.push({from:n.sourceKey,to:null,url:link.url,title:link.title||'',basis:'unresolved link'});
  for(const target of targets)if(target!==n.sourceKey)relations.push({from:n.sourceKey,to:target,url:link.url,title:link.title||'',basis:exact?.size?'saved URL':'unique filename candidate'});
 }
 return relations;
}
export const coordinatorInstructions=`Organize the COMPLETE selected original material inventory into a course coordinator. Every original must appear exactly once in materials, even when its description was omitted or its content cannot be read. Return {materials:[{sourceKey,weeks:[strings],topics:[strings],role:lecture/page text/reading/assignment/past paper/mock/code/other,purpose:string}],groups:[{title:string,kind:week/topic/lecture/practice/other,sourceKeys:[supplied sourceKeys],description:string}],overview:string}. Use a concise purpose (prefer under 100 characters; at most 400 characters) and overview under 6000 characters. Keep groups under 1000 characters each. Use only inventory sourceKeys. Preserve lecture-to-document navigation: group a lecture description with its linked PDF/code/reading when supported by saved URL links. Unique filename candidates are uncertain; do not assert them as confirmed. Do not invent lecture numbers, weeks, prerequisites or document contents. Use empty labels when unknown. Omitted descriptions still carry navigation context. Unreadable materials remain references, not evidence of contents. Each material may belong to several groups. Groups and purposes are generated navigation, not original evidence.`;
export function validateCoordinator(value,inventory,roles){
 const ids=new Set(inventory.map(n=>n.sourceKey)),seen=new Set();
 const labels=v=>Array.isArray(v)&&v.length<=20&&v.every(x=>typeof x==='string'&&x.length<=180);
 if(!value||!Array.isArray(value.materials)||value.materials.length!==ids.size||!Array.isArray(value.groups)||value.groups.length>inventory.length*4+20||typeof value.overview!=='string'||value.overview.length>6000)throw Error('Incomplete coordinator. Every original must be represented; the previous Brain remains active.');
 for(const m of value.materials){if(!m||!ids.has(m.sourceKey)||seen.has(m.sourceKey)||!labels(m.weeks)||!labels(m.topics)||!roles.includes(m.role)||typeof m.purpose!=='string'||m.purpose.length>400)throw Error('Invalid coordinator material reference.');seen.add(m.sourceKey);}
 for(const g of value.groups)if(!g||typeof g.title!=='string'||g.title.length>200||!['week','topic','lecture','practice','other'].includes(g.kind)||typeof g.description!=='string'||g.description.length>1000||!Array.isArray(g.sourceKeys)||!g.sourceKeys.length||g.sourceKeys.some(id=>!ids.has(id)))throw Error('Invalid coordinator group reference.');
 return {version:COORDINATOR_VERSION,materials:inventory.map(n=>{const m=value.materials.find(m=>m.sourceKey===n.sourceKey);return {...n,weeks:m.weeks,topics:m.topics,role:m.role,purpose:m.purpose};}),relations:sourceRelations(inventory),groups:value.groups,overview:value.overview};
}
// Project any saved schema onto the current library: deleted IDs disappear, new and
// changed originals remain navigable but cannot inherit stale generated annotations.
export function currentCoordinator(build,versions){
 const inventory=materialInventory(versions.map(v=>({sourceKey:v.sourceKey,versions:[v]})));
 const old=new Map((build?.coordinator?.materials||[]).map(n=>[n.sourceKey,n]));
 const valid=new Set();
 const materials=inventory.map(n=>{const previous=old.get(n.sourceKey),current=previous?.versionId===n.versionId&&previous.path===n.path;if(current)valid.add(n.sourceKey);return {...n,documentId:n.versionId,status:current?'built':previous?'changed; rebuild needed':'not in current build',...(current?{weeks:previous.weeks,topics:previous.topics,role:previous.role,purpose:previous.purpose,knowledgeStatus:previous.entryIds?.length?'summarized':'reference only',omittedSections:(previous.decisions||[]).filter(d=>d.decision==='omit').length,omissionReasons:[...new Set(previous.omitted||[])].slice(0,3).map(reason=>reason.slice(0,500))}:{} )};});
 const groups=(build?.coordinator?.groups||[]).map(g=>({...g,description:g.sourceKeys.every(id=>valid.has(id))?g.description:'',sourceKeys:g.sourceKeys.filter(id=>valid.has(id))})).filter(g=>g.sourceKeys.length);
 return {version:COORDINATOR_VERSION,materials,relations:sourceRelations(inventory),groups};
}

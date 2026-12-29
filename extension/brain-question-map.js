// Convert response-local array offsets to stable IDs in the published knowledge.
export function documentQuestionMap(result,entries){
 return (Array.isArray(result?.questionCoverage)?result.questionCoverage:[]).filter(q=>q&&typeof q.label==='string'&&typeof q.unitId==='string'&&Array.isArray(q.entryIndexes)&&q.entryIndexes.length&&q.entryIndexes.every(i=>Number.isInteger(i)&&result.entries?.[i]?.sources?.includes(q.unitId))).map(q=>{
  const originals=q.entryIndexes.map(i=>result.entries[i]).filter(Boolean);
  const entryIds=entries.filter(e=>e.sources.includes(q.unitId)&&originals.some(o=>(o.id&&o.id===e.id)||o.content===e.content)).map(e=>e.id);
  return {label:q.label,unitId:q.unitId,entryIds:[...new Set(entryIds)],status:entryIds.length?'linked':'needs review'};
 });
}
export function restoreQuestionMaps(build,records){
 const owners=new Map();for(const batch of build.batches)for(const id of batch.units)owners.set(id,batch.sourceKey);
 const maps=build.questionCoverage ||= {};
 for(const result of records.flatMap(r=>r.documents||[r])){
  for(const q of documentQuestionMap(result,build.entries)){
   const key=owners.get(q.unitId);if(!key)continue;
   const list=maps[key] ||= [],old=list.find(x=>x.unitId===q.unitId&&x.label===q.label);
   if(old){old.entryIds=[...new Set([...old.entryIds,...q.entryIds])];old.status=old.entryIds.length?'linked':'needs review';}else list.push(q);
  }
 }
 return maps;
}

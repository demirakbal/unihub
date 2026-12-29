// Filename matching is deliberately course-scoped; callers supply one course only.
const name=value=>String(value||'').normalize('NFC').trim();
export function findNamedMaterial(material,items){
 const filename=name(material.fileName||material.localBlob?.name||material.collectedFileName);
 return filename?items.find(i=>name(i.versions.at(-1)?.fileName||(i.versions.at(-1)?.fileId?i.versions.at(-1)?.title:''))===filename):undefined;
}
// A new snapshot inherits completed source artifacts, never mutable course-wide
// conclusions. Those are recomputed from all retained evidence using their caches.
export function carryForwardBrain(previous,items){
 const reusable=new Set(items.filter(i=>{
  const v=i.versions.at(-1);
  return previous.documents?.[i.sourceKey]===v.id&&(previous.entries||[]).filter(e=>e.sourceKey===i.sourceKey).every(e=>e.versionId===v.id&&(e.sourcePath||'')===(v.path||''));
 }).map(i=>i.sourceKey));
 const pick=object=>Object.fromEntries(Object.entries(object||{}).filter(([key])=>reusable.has(key)));
 return structuredClone({inheritedFrom:previous.id,migrated:true,documents:pick(previous.documents),entries:(previous.entries||[]).filter(e=>reusable.has(e.sourceKey)),batches:(previous.batches||[]).filter(b=>reusable.has(b.sourceKey)),questionCoverage:pick(previous.questionCoverage),...(previous.verification?{verification:{...previous.verification,documents:pick(previous.verification.documents)}}:{}),unavailable:(previous.unavailable||[]).filter(u=>items.some(i=>reusable.has(i.sourceKey)&&i.versions.at(-1).id===u.versionId))});
}

export function brainContents(courseKey,items,build,{selected}={}){
 const active=build?.status==='complete'?build:null;
 return {version:1,courseKey,activeBuild:active?.id||null,sources:items.map(i=>{
  const v=i.versions.at(-1),old=active?.sources?.find(s=>s.sourceKey===i.sourceKey),entries=(active?.entries||[]).filter(e=>e.sourceKey===i.sourceKey);
  const status=selected&&!selected.has(i.sourceKey)?'excluded':old?.versionId===v.id?(entries.length?'included':'reference_only'):old?'updated_pending':'new_pending';
  return {sourceKey:i.sourceKey,versionId:v.id,fileName:v.fileName||v.title||i.sourceKey,status,topics:[...new Set(entries.flatMap(e=>e.topics||[]))],path:active?.sourceFiles?.[i.sourceKey]||v.path||''};
 })};
}
export function brainContentsText(inventory){
 const labels={included:'Included',reference_only:'Included as reference only; no study notes',new_pending:'New — waiting for Build Brain',updated_pending:'Updated — waiting for Build Brain; previous version remains active',excluded:'Excluded from next build'};
 const clean=value=>String(value||'').replace(/[\r\n\t]/g,' ');
 return ['Brain contents',`Course: ${inventory.courseKey}`,`Active build: ${inventory.activeBuild||'None yet'}`,'','New files are matched by filename. Use Updated — analyze again for a revision.','This list is generated from saved source and build records. Editing it does not change the Brain.','',...inventory.sources.map(s=>`${clean(s.fileName)} · ${labels[s.status]}\n  Source: ${clean(s.sourceKey)} · version: ${clean(s.versionId)}${s.path?'\n  Original: '+clean(s.path):''}${s.topics.length?'\n  Topics: '+s.topics.map(clean).join(', '):''}`),''].join('\n');
}

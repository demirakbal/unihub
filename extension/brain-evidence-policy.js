// A distinct mode keeps old exam-conditioned checkpoints recoverable.
export const EVIDENCE_MODE='evidence';
export const QUALITY_POLICY='evidence-layers-v1';
export function attachedUnits(units){
 // The attached PDF supplies its own text and visuals. Keep the exact local
 // unit/page/offset mapping for citations, including multiple units on a page.
 const counts=new Map();for(const u of units)counts.set(u.page,(counts.get(u.page)||0)+1);
 return units.map(({text,...unit})=>!unit.page||counts.get(unit.page)>1?{...unit,text}:unit);
}
export function evidenceInstructions(instructions){
 if(instructions.includes('Relevance is assigned later.'))return instructions;
 return instructions.replace('in the context of the supplied assessment map','as reusable factual source evidence, independently of exam relevance')
  .replace('distinct assessed skills','all substantive concepts and skills')
  .replace(', or explicitly out-of-scope material (identify evidence)','')
  +' Preserve definitions, exact equations and conditions, notation, worked examples, exercises and diagram meaning even if not examined. Do not solve unanswered exercises or add unsupported explanations. Relevance is assigned later. For attached PDFs, units are citation/page/offset references: read the actual attachment, not just its references.';
}
export function retainFactualReadings(readings){
 const entries=[],seen=new Set(),coverage=new Map(),needsReview=new Set();
 for(const r of readings){
  for(const e of r.evidenceEntries||r.entries){const key=JSON.stringify([e.content,e.sources]);if(!seen.has(key)){seen.add(key);entries.push(e);}}
  for(const c of r.coverage){const previous=coverage.get(c.id);if(!previous||c.decision==='keep'||(c.decision==='uncertain'&&previous.decision==='omit'))coverage.set(c.id,c);}
  for(const id of r.needsReview)needsReview.add(id);
 }
 // The compact entry field stays compatible with the old per-response contract.
 // ALL detailed readings remain validated and are used by the builder and tutor.
 return {entries:entries.slice(0,35),evidenceEntries:entries,coverage:[...coverage.values()],omitted:'',needsReview:[...needsReview]};
}

export const uncertainOriginalIds=result=>[...new Set([...(result.unresolvedEvidence||[]),...(result.coverage||[]).filter(c=>c.decision==='uncertain').map(c=>c.id)])];

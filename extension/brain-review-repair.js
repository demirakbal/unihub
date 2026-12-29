// Exact, unambiguous references need no model. Unknown references never disappear.
export async function repairReviewReferences(response,outline,ask){
 const ids=new Set(outline.map(u=>u.id)),resolved=[],unresolved=[];
 const refs=response?.needsReview;
 if(Array.isArray(refs))for(const ref of refs){
  const matches=outline.filter(u=>u.id===ref||u.label===ref);
  if(matches.length===1)resolved.push(matches[0].id);else unresolved.push(ref);
 }
 if(Array.isArray(refs)&&!unresolved.length)return [...new Set(resolved)];
 const data={allowedUnits:outline,...(Array.isArray(refs)?{references:unresolved}:{response})};
 const fixed=await ask(data),requested=Array.isArray(refs)?unresolved.length>0:refs!=null&&JSON.stringify(refs)!=='[]'&&refs!=='';
 if(!Array.isArray(fixed?.needsReview)||fixed.needsReview.some(id=>!ids.has(id))||(requested&&!fixed.needsReview.length)){
  const e=Error('Review references could not be repaired. Saved analysis is retained.');e.code='BRAIN_REVIEW_REFERENCES';throw e;
 }
 return [...new Set([...resolved,...fixed.needsReview])];
}

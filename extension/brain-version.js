// Bump when generated knowledge or its interpretation becomes incompatible.
// A generation separates deliberate fresh starts under the same algorithm.
export const BRAIN_ALGORITHM='course-map-5';
export const compatibleBrain=value=>value?.algorithm===BRAIN_ALGORITHM&&typeof value.generation==='string'&&!!value.generation;

export function buildPlan(progress,active,{fresh=false}={}){
 const checkpoint=compatibleBrain(progress)?progress:null;
 const prior=checkpoint||(compatibleBrain(active)?active:null);
 const outdated=Boolean(progress&&!checkpoint||active&&!compatibleBrain(active));
 const resumable=Boolean(checkpoint&&checkpoint.phase!=='complete');
 return {
  algorithm:BRAIN_ALGORITHM,
  generation:fresh?null:prior?.generation||null,
  outdated,resumable,
  label:resumable?'Resume build':prior?'Update Brain':outdated?'Rebuild from scratch':'Build Brain'
 };
}

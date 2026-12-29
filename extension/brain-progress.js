// Live activity is deliberately separate from persisted build checkpoints.
export function brainActivities(onChange,now=Date.now){
 const active=new Map();
 const emit=()=>onChange([...active.values()].map(value=>({...value})));
 return {async run(id,title,work){
  const value={id,title,stage:'Analyzing documents',startedAt:now()};
  active.set(id,value);emit();
  try{return await work({update(stage){value.stage=stage;emit();}});}
  finally{active.delete(id);emit();}
 }};
}
export function activityStage(text=''){
 if(/connect|reconcil/i.test(text))return 'Connecting document topics';
 if(/^Saving document|^Document saved|commit/i.test(text))return 'Saving document';
 if(/review|evidence/i.test(text))return 'Reviewing original pages';
 if(/read.*local/i.test(text))return 'Reading local copy';
 if(/prepar|upload|open/i.test(text))return 'Preparing document';
 if(/restor|cach/i.test(text))return 'Restoring saved work';
 return 'Analyzing document';
}
export function buildPhase(phase){
 return ({assessment:'Analyzing exams and requirements',materials:'Analyzing course materials',coverage:'Checking coverage',coordinator:'Organizing the Brain',guides:'Connecting topics and practice',complete:'Build complete'})[phase]||'Preparing build';
}

// One catalogue for the chat picker, settings and native helper.
export const SOL='gpt-6.2-sol',ASTRA='gpt-6.3-astra';
export const MODEL_LABELS={[SOL]:'GPT-6.2 Sol',[ASTRA]:'GPT-6.3 Astra'};
export const MODEL_DEFAULTS={
 tutor:{model:SOL,effort:'medium'},
 brain:{model:ASTRA,effort:'high'}
};
const reasoning=['low','medium','high','xhigh','max'];
export const MODEL_EFFORTS={[SOL]:reasoning,[ASTRA]:reasoning};
export const EFFORT_LABELS={low:'Light',medium:'Medium',high:'High',xhigh:'Very high',max:'Maximum'};

export function supportedModel(model,effort){
 return typeof model==='string'&&Object.hasOwn(MODEL_EFFORTS,model)&&MODEL_EFFORTS[model].includes(effort);
}
export function requestModel(body){
 const defaults=body.brainProgress===true?MODEL_DEFAULTS.brain:MODEL_DEFAULTS.tutor;
 const model=body.model??defaults.model,effort=body.reasoningEffort??defaults.effort;
 if(!supportedModel(model,effort))throw Error('Unsupported model or reasoning effort.');
 return {model,effort};
}

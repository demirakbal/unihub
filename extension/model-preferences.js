import {MODEL_DEFAULTS as defaults,supportedModel} from './tutor-models.js';
export const preferenceKey=purpose=>{if(!Object.hasOwn(defaults,purpose))throw Error('Unknown model preference.');return `uniHubModelDefaultV1:${purpose}`;};
export function readModelDefault(purpose){
 const key=preferenceKey(purpose);
 try{const value=JSON.parse(localStorage.getItem(key));if(supportedModel(value?.model,value?.effort))return {model:value.model,effort:value.effort};}catch{}
 return {...defaults[purpose]};
}
export function saveModelDefault(purpose,value){
 const key=preferenceKey(purpose);
 if(!supportedModel(value?.model,value?.effort))throw Error('Choose a supported model and reasoning level.');
 const saved={model:value.model,effort:value.effort};
 localStorage.setItem(key,JSON.stringify(saved));
 window.dispatchEvent(new CustomEvent('unihub-model-default-change',{detail:{purpose,value:saved}}));
}

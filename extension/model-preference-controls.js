import {MODEL_EFFORTS,EFFORT_LABELS,MODEL_LABELS as labels} from './tutor-models.js';
import {readModelDefault,saveModelDefault,preferenceKey} from './model-preferences.js';
import {customSelect} from './custom-select.js';
const node=(tag,text)=>{const element=document.createElement(tag);if(text!==undefined)element.textContent=text;return element;};
export function mountModelPreferences(dialog){
 if(!dialog||dialog.querySelector('#model-default-preferences'))return;
 const section=node('section');section.id='model-default-preferences';
 const status=node('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const refreshers=[];
 for(const [purpose,title,description] of [
  ['tutor','Default Tutor reasoning','Used after refresh. You can change the model and reasoning in the chat without changing this default.'],
  ['brain','Brain Building reasoning','Used for new Brain requests, independently of the chat selection. Completed build sections are kept when resuming.']
 ]){
  const heading=node('h3',title),modelLabel=node('label','Model'),effortLabel=node('label','Reasoning');
  const model=node('select'),effort=node('select');model.id=`default-${purpose}-model`;effort.id=`default-${purpose}-effort`;modelLabel.htmlFor=model.id;effortLabel.htmlFor=effort.id;
  for(const value of Object.keys(MODEL_EFFORTS)){const option=node('option',labels[value]||value);option.value=value;model.append(option);}
  section.append(heading,node('p',description),modelLabel,model,effortLabel,effort);
  const options=selected=>{effort.replaceChildren();for(const value of MODEL_EFFORTS[model.value]){const option=node('option',EFFORT_LABELS[value]);option.value=value;effort.append(option);}effort.value=MODEL_EFFORTS[model.value].includes(selected)?selected:'low';};
  const initial=readModelDefault(purpose);model.value=initial.model;options(initial.effort);
  const modelMenu=customSelect(model,`${title} model`,dialog),effortMenu=customSelect(effort,`${title} level`,dialog);
  const refresh=()=>{const saved=readModelDefault(purpose);model.value=saved.model;options(saved.effort);modelMenu.sync();effortMenu.sync();};refreshers.push(refresh);
  const save=()=>{try{saveModelDefault(purpose,{model:model.value,effort:effort.value});status.textContent=`${title} saved: ${labels[model.value]} · ${EFFORT_LABELS[effort.value]}.`;}catch(error){refresh();status.textContent=`Could not save the default: ${error.message}`;}};
  model.addEventListener('change',()=>{options(effort.value);effortMenu.sync();save();});effort.addEventListener('change',save);
 }
 section.append(status);dialog.querySelector('#theme-status').after(section);
 window.addEventListener('storage',event=>{if(event.key===null||['tutor','brain'].some(p=>event.key===preferenceKey(p)))for(const refresh of refreshers)refresh();});
}

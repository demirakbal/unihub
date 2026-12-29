import {readLearningMemory,updateLearningMemory,deleteLearningMemory} from './tutor-learning.js';

export function tutorUpdate(text){
 const match=/^update tutor\s*(?:[:—-]\s*([\s\S]*))?$/i.exec(text.trim());
 return match?match[1]?.trim()||'':null;
}

export async function showTutorPreferences(courseKey,draft=''){
 const notes=(await readLearningMemory(courseKey)).filter(n=>n.kind==='preference');
 const dialog=document.createElement('dialog');
 dialog.className='brain-reader tutor-preferences';
 dialog.setAttribute('aria-label','How to teach me');
 const element=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el;};
 const button=(label,fn)=>{const b=element('button',label);b.type='button';b.onclick=fn;return b;};
 const list=element('div',''),field=element('textarea',''),notice=element('p','');
 notice.setAttribute('role','status');
 field.setAttribute('aria-label','Teaching preference');
 field.maxLength=1000;field.rows=4;field.placeholder='Define each symbol before using a formula.';
 field.value=draft;
 let editing=null,busy=false;
 const edit=n=>{editing=n;field.value=n?.text||'';save.textContent=n?'Save changes':'Save preference';field.focus();};
 async function commit(remove=false){
  if(busy)return;
  busy=true;save.disabled=true;
  try{
   if(remove){
    await deleteLearningMemory(courseKey,editing.id);
    notes.splice(notes.indexOf(editing),1);
   }else{
    const updated=await updateLearningMemory(courseKey,{kind:'preference',id:editing?.id,text:field.value});
    if(editing)notes[notes.indexOf(editing)]=updated;
    else notes.push(updated);
   }
   edit(null);paint();notice.textContent=remove?'Preference removed.':'Tutor updated for this course.';
  }catch(e){notice.textContent=e.message;}finally{busy=false;save.disabled=false;}
 }
 const save=button('Save preference',()=>commit());
 function paint(){
  list.replaceChildren();
  for(const n of notes){
   const row=element('section','');
   row.append(element('p',n.text),button('Edit',()=>{if(!busy)edit(n);}),button('Remove',event=>{
    if(busy)return;
    const b=event.currentTarget;b.textContent='Confirm removal';
    b.onclick=()=>{if(!busy){editing=n;commit(true);}};
   }));
   list.append(row);
  }
 }
 dialog.append(button('Close',()=>dialog.close()),element('h2','How to teach me'),
  element('p','Saved for this course in Automatic and Web enabled chats. To suggest a change from chat, type “Update tutor” followed by a colon and your preference.'),
  field,save,button('New preference',()=>{if(!busy)edit(null);}),notice,list);
 dialog.onclose=()=>dialog.remove();paint();document.body.append(dialog);dialog.showModal();field.focus();
}

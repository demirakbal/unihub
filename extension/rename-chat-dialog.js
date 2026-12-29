export function showRenameChatDialog(currentTitle,onSave){
 const dialog=document.createElement('dialog');dialog.className='rename-chat-dialog';
 dialog.setAttribute('aria-labelledby','rename-chat-heading');dialog.setAttribute('aria-describedby','rename-chat-hint');
 const make=(tag,text,className)=>{const element=document.createElement(tag);element.textContent=text;if(className)element.className=className;return element;};
 const form=make('form',''),heading=make('h2','Rename chat');heading.id='rename-chat-heading';
 const hint=make('p','Keep it short and recognizable','rename-chat-hint');hint.id='rename-chat-hint';
 const close=make('button','×','rename-chat-close');close.type='button';close.setAttribute('aria-label','Close rename chat');
 const input=make('input','');input.type='text';input.value=currentTitle;input.maxLength=80;input.required=true;input.setAttribute('aria-label','Chat name');input.autocomplete='off';
 const error=make('p','','rename-chat-error');error.setAttribute('role','alert');error.hidden=true;
 const actions=make('div','','rename-chat-actions'),cancel=make('button','Cancel'),save=make('button','Save','rename-chat-save');cancel.type='button';save.type='submit';
 let saving=false;
 const dismiss=()=>{if(!saving)dialog.close();};close.onclick=cancel.onclick=dismiss;
 input.oninput=()=>{save.disabled=saving||!input.value.trim();error.hidden=true;};
 dialog.addEventListener('cancel',event=>{if(saving)event.preventDefault();});
 dialog.addEventListener('keydown',event=>event.stopPropagation());
 dialog.addEventListener('click',event=>{if(event.target===dialog){const rect=dialog.getBoundingClientRect();if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom)dismiss();}});
 form.onsubmit=async event=>{
  event.preventDefault();const title=input.value.trim();if(saving||!title)return;
  saving=true;save.disabled=cancel.disabled=close.disabled=input.disabled=true;error.hidden=true;
  try{await onSave(title);dialog.close();}
  catch(reason){error.textContent=reason.message||'Chat could not be renamed.';error.hidden=false;}
  finally{saving=false;save.disabled=cancel.disabled=close.disabled=input.disabled=false;}
 };
 actions.append(cancel,save);form.append(close,heading,hint,input,error,actions);dialog.append(form);
 // Keep the dialog in the tutor subtree when full-screen mode makes the rest of the page inert.
 (document.getElementById('course-tutor')||document.body).append(dialog);
 dialog.addEventListener('close',()=>dialog.remove(),{once:true});dialog.showModal();input.focus();input.setSelectionRange(input.value.length,input.value.length);
}

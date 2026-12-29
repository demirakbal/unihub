let currentDialog=null;
export function confirmDialog({title,message,confirmLabel='Delete',parent=document.body,alert=false}){
 if(currentDialog){
  if(!alert)return Promise.resolve(false);
  return new Promise(resolve=>currentDialog.addEventListener('close',()=>queueMicrotask(()=>resolve(confirmDialog({title,message,confirmLabel,parent,alert}))),{once:true}));
 }
 return new Promise(resolve=>{
  const previousFocus=document.activeElement,dialog=document.createElement('dialog');currentDialog=dialog;
  dialog.className='rename-chat-dialog hub-confirm-dialog';
  const make=(tag,text,className)=>{const n=document.createElement(tag);n.textContent=text;if(className)n.className=className;return n;};
  const heading=make('h2',title),description=make('p',message,'rename-chat-hint');
  heading.id='confirm-heading-'+crypto.randomUUID();description.id='confirm-description-'+crypto.randomUUID();dialog.setAttribute('aria-labelledby',heading.id);dialog.setAttribute('aria-describedby',description.id);
  const close=make('button','×','rename-chat-close'),cancel=make('button','Cancel'),confirm=make('button',confirmLabel,alert?'rename-chat-save':'hub-confirm-delete'),actions=make('div','','rename-chat-actions');
  for(const button of [close,cancel,confirm])button.type='button';close.setAttribute('aria-label','Close confirmation');
  let accepted=false;
  close.onclick=cancel.onclick=()=>dialog.close();confirm.onclick=()=>{accepted=true;dialog.close();};
  dialog.addEventListener('keydown',event=>event.stopPropagation());
  dialog.addEventListener('click',event=>{if(event.target!==dialog)return;const r=dialog.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)dialog.close();});
  dialog.addEventListener('close',()=>{dialog.remove();currentDialog=null;if(previousFocus?.isConnected)previousFocus.focus();resolve(accepted);},{once:true});
  if(!alert)actions.append(cancel);actions.append(confirm);dialog.append(close,heading,description,actions);parent.append(dialog);dialog.showModal();(alert?confirm:cancel).focus();
 });
}

export function alertDialog({title,message,parent=document.body}){return confirmDialog({title,message,parent,confirmLabel:'OK',alert:true});}

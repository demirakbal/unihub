// Shared Calendar and Announcements controls; panels supply only their own data work.
function useIcon(button,name){
 const template=document.getElementById(`panel-${name}-icon`);
 button.replaceChildren(template.content.cloneNode(true));
 button.classList.add('calendar-settings-button');
}
export function bindPanelRefresh({button,status,refresh,successDuration=30000}){
 useIcon(button,'refresh');let timer;
 function show(message,hasErrors=false){
  clearTimeout(timer);status.textContent=message;
  if(message&&!hasErrors)timer=setTimeout(()=>{status.textContent='';},successDuration);
 }
 async function run(){
  if(button.disabled)return;
  button.disabled=true;show('');button.classList.add('is-loading');button.setAttribute('aria-busy','true');
  try{const result=await refresh();show(result?.message||'',result?.hasErrors===true);}
  catch(error){show(error.message||'Refresh could not finish. Please try again.',true);}
  finally{button.disabled=false;button.classList.remove('is-loading');button.removeAttribute('aria-busy');}
 }
 button.onclick=run;
 return {run,showError:message=>show(message,true)};
}
export function bindPanelSettings({button,dialog,close,form,status,prepare,save,onSaved,showError}){
 useIcon(button,'settings');
 button.onclick=async()=>{
  if(button.disabled)return;button.disabled=true;
  try{await prepare();status.textContent='';dialog.showModal();}
  catch(error){showError(error.message||'Settings could not be opened.');}
  finally{button.disabled=false;}
 };
 close.onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>button.focus());
 form.onsubmit=async event=>{
  event.preventDefault();const submit=event.submitter||form.querySelector('[type="submit"]');if(submit.disabled)return;submit.disabled=true;status.textContent='';
  try{await save();dialog.close();await onSaved();}
  catch(error){if(dialog.open)status.textContent=error.message||'Settings could not be saved. Try again.';else showError(error.message||'The view could not be refreshed.');}
  finally{submit.disabled=false;}
 };
}

// Observe only the signed-in school inbox; no polling, external service or phone alerts.
(()=>{
 globalThis.uniHubSchoolMailObserver?.disconnect();
 const mailbox='student@example.invalid';let timer=null,last='',stopped=false;
 const observer=new MutationObserver(schedule);
 function disconnect(){stopped=true;observer.disconnect();clearTimeout(timer);window.removeEventListener('hashchange',schedule);}
 function schedule(){if(!stopped&&timer===null)timer=setTimeout(flush,1000);}
 async function flush(){
  timer=null;if(stopped)return;
  const result=globalThis.uniHubSchoolMailSnapshot(mailbox);
  if(!result.match||result.error||result.loading)return;
  const fingerprint=JSON.stringify(result);
  if(fingerprint===last)return;
  try{
   const reply=await chrome.runtime.sendMessage({type:'school-mail-snapshot',snapshot:result});
   if(reply?.saved)last=fingerprint;
  }catch{disconnect();}
 }
 observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['data-legacy-thread-id','data-legacy-last-message-id','data-legacy-last-non-draft-message-id','aria-label']});
 window.addEventListener('hashchange',schedule);
 globalThis.uniHubSchoolMailObserver={disconnect};schedule();
})();

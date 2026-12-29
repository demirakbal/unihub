// A classic head script covers module loading as well as initial local reads.
(()=>{
 const root=document.documentElement,pending=new Set(['theme','library','dashboard','announcements']);
 let ready=false,errorMessage='',timer;
 function showError(){
  if(ready)return;
  const screen=document.getElementById('startup-screen');if(!screen)return;
  root.dataset.startup='error';root.setAttribute('aria-busy','false');
  document.getElementById('startup-spinner').hidden=true;
  const message=document.getElementById('startup-error');message.textContent=errorMessage;message.hidden=false;
  const retry=document.getElementById('startup-retry');retry.hidden=false;retry.onclick=()=>location.reload();
  screen.setAttribute('aria-label','Uni Hub could not finish loading');
 }
 function fail(){
  if(ready)return;
  clearTimeout(timer);errorMessage='Uni Hub could not finish loading. Reload to try again.';
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',showError,{once:true});else showError();
 }
 function finish(){
  if(ready||pending.size)return;
  requestAnimationFrame(()=>{
   if(ready||pending.size)return;
   ready=true;clearTimeout(timer);delete root.dataset.startup;root.removeAttribute('aria-busy');
   document.getElementById('startup-screen')?.remove();
   window.dispatchEvent(new Event('uni-hub-ready'));
  });
 }
 window.uniHubStartup={track(name,promise){
  if(ready)return;
  pending.add(name);
  Promise.resolve(promise).then(()=>{pending.delete(name);finish();},fail);
 }};
 // Import/evaluation failures may happen before a module can register its task.
 window.addEventListener('error',event=>{if(!ready&&(event.target?.tagName==='SCRIPT'||event instanceof ErrorEvent))fail();},true);
 timer=setTimeout(fail,30000);
})();

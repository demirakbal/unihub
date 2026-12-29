import './school-mail-store.js';
export const SCHOOL_MAILBOX='student@example.invalid';
export const SCHOOL_INBOX=`https://mail.google.com/mail/?authuser=${encodeURIComponent(SCHOOL_MAILBOX)}#inbox`;
export const MAIL_STORE='uniHubSchoolMailV1';
export function requestSchoolMailAccess(){
 const origin='https://mail.google.com/*',manifest=chrome.runtime.getManifest();
 if(!(manifest.optional_host_permissions||[]).includes(origin))throw Error('Reload the Uni Hub extension, then close and reopen Uni Hub to enable school mail access.');
 return chrome.permissions.request({origins:[origin]});
}
async function openSchoolMailReader(url){
 const hubTab=await chrome.tabs.getCurrent();
 const tab=await chrome.tabs.create({url,active:false,...(hubTab?{windowId:hubTab.windowId,openerTabId:hubTab.id}:{})});
 const keepHubActive=info=>{
  if(info.tabId===tab.id&&hubTab?.id)chrome.tabs.update(hubTab.id,{active:true}).catch(()=>{});
 };
 chrome.tabs.onActivated.addListener(keepHubActive);
 const close=async()=>{
  try{
   await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',func:()=>{
    window.onbeforeunload=null;
    window.addEventListener('beforeunload',event=>{event.stopImmediatePropagation();event.returnValue='';},{capture:true});
   }}).catch(()=>{});
   const current=await chrome.tabs.get(tab.id).catch(()=>null);
   if(current?.active&&hubTab?.id)await chrome.tabs.update(hubTab.id,{active:true}).catch(()=>{});
   await chrome.tabs.remove(tab.id).catch(()=>{});
  }finally{chrome.tabs.onActivated.removeListener(keepHubActive);}
 };
 try{
  await new Promise((resolve,reject)=>{
   const finish=error=>{clearTimeout(timer);chrome.tabs.onUpdated.removeListener(updated);error?reject(error):resolve();};
   const updated=(id,change)=>{if(id===tab.id&&change.status==='complete')finish();};
   const timer=setTimeout(()=>finish(Error('Gmail took too long to open. Try Refresh again.')),30000);
   chrome.tabs.onUpdated.addListener(updated);
   chrome.tabs.get(tab.id).then(current=>{if(current.status==='complete')finish();},finish);
  });
  return {tab,close};
 }catch(error){await close();throw error;}
}
export async function fetchSchoolMail(){
 const {tab,close}=await openSchoolMailReader(SCHOOL_INBOX);
 try{
  await chrome.scripting.executeScript({target:{tabId:tab.id},files:['school-mail-dom.js']});
  const replies=await chrome.scripting.executeScript({target:{tabId:tab.id},func:async mailbox=>{
   if(location.origin!=='https://mail.google.com')return {error:'Sign in to Gmail with your school account, then press refresh.'};
   return new Promise(resolve=>{
    const finish=result=>{clearTimeout(timer);observer.disconnect();resolve(result);};
    const inspect=()=>{
     const account=document.querySelector('[aria-label*="Google Account:"]')?.getAttribute('aria-label')||'';
     if(!account)return;
     if(!account.toLowerCase().includes(mailbox.toLowerCase())){
      finish({error:'Sign in to Gmail with your school account, then press refresh.'});return;
     }
     const result=globalThis.uniHubSchoolMailSnapshot(mailbox);
     if(!result.loading)finish(result);
    };
    const observer=new MutationObserver(inspect);
    const timer=setTimeout(()=>finish({error:'Gmail took too long to load. Try Refresh again.'}),30000);
    observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['role','aria-label']});
    inspect();
   });
  },args:[SCHOOL_MAILBOX]});
  const result=replies[0]?.result;
  if(result?.error)throw Error(result.error);
  if(!result?.match||!Array.isArray(result.items)||result.items.length>200)throw Error('The school inbox could not be read. Saved announcements were kept.');
  return result;
 }finally{await close();}
}

export const mergeSchoolMail=result=>globalThis.uniHubSchoolMailStore.merge(result);
export async function enableAutomaticSchoolMail(){
 const reply=await chrome.runtime.sendMessage({type:'school-mail-enable-observer'});
 if(reply?.error)throw Error(reply.error);
 return reply?.enabled===true;
}

const MAIL_BODY_CACHE='uniHubSchoolMailBodiesV1',MAIL_BODY_TTL=7*24*60*60*1000;
function unexpiredMailBodies(saved,now){
 return Object.fromEntries(Object.entries(saved||{}).filter(([,entry])=>typeof entry?.text==='string'&&Number.isFinite(entry.lastOpened)&&now-entry.lastOpened<MAIL_BODY_TTL));
}
export async function pruneSchoolMailBodies(){
 await navigator.locks.request(MAIL_BODY_CACHE,async()=>{
  const saved=(await chrome.storage.local.get(MAIL_BODY_CACHE))[MAIL_BODY_CACHE]||{};
  const retained=unexpiredMailBodies(saved,Date.now());
  if(Object.keys(retained).length!==Object.keys(saved).length)await chrome.storage.local.set({[MAIL_BODY_CACHE]:retained});
 });
}
export async function fetchFullSchoolMail(item){
 const key=`${item.id}:${item.messageId}`;
 return navigator.locks.request(`${MAIL_BODY_CACHE}:${key}`,async()=>{
  const saved=(await chrome.storage.local.get(MAIL_BODY_CACHE))[MAIL_BODY_CACHE];
  const bodies=unexpiredMailBodies(saved,Date.now());
  const text=bodies[key]?.formatVersion===2?bodies[key].text:await fetchSchoolMailBody(item);
  await navigator.locks.request(MAIL_BODY_CACHE,async()=>{
   const latest=(await chrome.storage.local.get(MAIL_BODY_CACHE))[MAIL_BODY_CACHE];
   const retained=unexpiredMailBodies(latest,Date.now());
   retained[key]={text,lastOpened:Date.now(),formatVersion:2};
   await chrome.storage.local.set({[MAIL_BODY_CACHE]:retained});
  });
  return text;
 });
}

async function fetchSchoolMailBody(item){
 if(!/^[a-f0-9]{1,40}$/.test(item.id)||!/^[a-f0-9]{1,40}$/.test(item.messageId))throw Error('This email has an invalid message identifier.');
 let url;try{url=new URL(item.url);}catch{throw Error('This email has an invalid source link.');}
 if(url.origin!=='https://mail.google.com'||!/^\/mail\/u\/\d+\/$/.test(url.pathname)||url.hash!=='#inbox/'+item.id||url.username||url.password)throw Error('This email has an invalid school mail link.');
 const {tab,close}=await openSchoolMailReader(url.href);
 try{
  const replies=await chrome.scripting.executeScript({target:{tabId:tab.id},func:async(mailbox,messageId)=>{
   if(location.origin!=='https://mail.google.com')return {error:'Sign in to Gmail with your school account, then press refresh.'};
   return new Promise(resolve=>{
    let observer,timer;
    const finish=result=>{clearTimeout(timer);observer?.disconnect();resolve(result);};
    function inspect(){
     const account=document.querySelector('[aria-label*="Google Account:"]')?.getAttribute('aria-label')||'';
     if(!account)return;
     if(!account.toLowerCase().includes(mailbox.toLowerCase())){finish({error:'Sign in to Gmail with your school account, then press refresh.'});return;}
     const message=document.querySelector(`[data-legacy-message-id="${messageId}"]`),body=message?.querySelector('.a3s');
     if(!body)return;
     if(/\[Message clipped\]/i.test(message.textContent)){finish({error:'Gmail has clipped this message. Open the original email and choose View entire message.'});return;}
     const copy=body.cloneNode(true);
     copy.querySelectorAll('script,style,noscript,iframe,object,embed,form').forEach(node=>node.remove());
     copy.querySelectorAll('a[href]').forEach(node=>{
      const href=node.href,label=node.textContent||'';
      if(/^https?:\/\//i.test(href)&&label.trim()!==href)node.append(' '+href);
     });
     copy.querySelectorAll('br').forEach(node=>node.replaceWith('\n'));
     copy.querySelectorAll('p,div,li,tr,h1,h2,h3,h4,h5,h6,blockquote').forEach(node=>node.append('\n'));
     copy.querySelectorAll('img').forEach(node=>node.replaceWith(node.getAttribute('alt')||''));
     const text=(copy.textContent||'')
      .replace(/\r\n?/g,'\n')
      .replace(/[\t \u00a0]+/g,' ')
      .replace(/ *\n */g,'\n')
      .replace(/\n{3,}/g,'\n\n')
      .trim();
     finish(text?{text}:{error:'This email has no readable text. Open the original email for images or attachments.'});
    }
    observer=new MutationObserver(inspect);observer.observe(document.documentElement,{subtree:true,childList:true,characterData:true,attributes:true,attributeFilter:['aria-label','data-legacy-message-id']});
    timer=setTimeout(()=>finish({error:'The complete email could not be loaded. Open the original email or try again.'}),30000);
    inspect();
   });
  },args:[SCHOOL_MAILBOX,item.messageId]});
  const result=replies[0]?.result;
  if(!result||result.error)throw Error(result?.error||'The complete email could not be read.');
  return result.text;
 }finally{await close();}
}

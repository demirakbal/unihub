import {openSchoolMailReader,readGmail,openSignIn} from './school-mail-access.js';
export {requestSchoolMailAccess} from './school-mail-access.js';
import './school-mail-store.js';
export const SCHOOL_MAILBOX='student@example.invalid';
export const SCHOOL_INBOX=`https://mail.google.com/mail/?authuser=${encodeURIComponent(SCHOOL_MAILBOX)}#inbox`;
export const MAIL_STORE='uniHubSchoolMailV1';
export const reconnectSchoolMail=onReturn=>openSignIn(SCHOOL_INBOX,onReturn);
// Gmail's /u/0, /u/1, ... assignments can change after signing in again.
export const schoolMessageUrl=item=>/^[a-f0-9]{1,40}$/.test(item.id)?SCHOOL_INBOX+'/'+item.id:SCHOOL_INBOX;

export async function fetchSchoolMail(){
 const {tab,close}=await openSchoolMailReader(SCHOOL_INBOX);
 try{
  await readGmail(tab.id,{files:['school-mail-dom.js']});
  const result=await readGmail(tab.id,{func:async mailbox=>{
   if(location.origin!=='https://mail.google.com')return {needsLogin:true};
   return new Promise(resolve=>{
    const finish=result=>{clearTimeout(timer);observer.disconnect();resolve(result);};
    const inspect=()=>{
     const account=document.querySelector('[aria-label*="Google Account:"]')?.getAttribute('aria-label')||'';
     if(!account){
      if(document.querySelector('a[href*="accounts.google.com/ServiceLogin"],input[type="email"]'))finish({needsLogin:true});
      return;
     }
     if(!account.toLowerCase().includes(mailbox.toLowerCase())){
      finish({needsLogin:true});return;
     }
     const result=globalThis.uniHubSchoolMailSnapshot(mailbox);
     if(!result.loading)finish(result);
    };
    const observer=new MutationObserver(inspect);
    const timer=setTimeout(()=>finish(document.querySelector('[aria-label*="Google Account:"]')?{error:'Gmail took too long to load. Try Refresh again.'}:{needsLogin:true}),30000);
    observer.observe(document.documentElement,{subtree:true,childList:true,attributes:true,attributeFilter:['role','aria-label']});
    inspect();
   });
  },args:[SCHOOL_MAILBOX]});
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
 const {tab,close}=await openSchoolMailReader(schoolMessageUrl(item));
 try{
  const result=await readGmail(tab.id,{func:async(mailbox,messageId)=>{
   if(location.origin!=='https://mail.google.com')return {needsLogin:true};
   return new Promise(resolve=>{
    let observer,timer;
    const finish=result=>{clearTimeout(timer);observer?.disconnect();resolve(result);};
    function inspect(){
     const account=document.querySelector('[aria-label*="Google Account:"]')?.getAttribute('aria-label')||'';
     if(!account){
      if(document.querySelector('a[href*="accounts.google.com/ServiceLogin"],input[type="email"]'))finish({needsLogin:true});
      return;
     }
     if(!account.toLowerCase().includes(mailbox.toLowerCase())){finish({needsLogin:true});return;}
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
    timer=setTimeout(()=>finish(document.querySelector('[aria-label*="Google Account:"]')?{error:'The complete email could not be loaded. Open the original email or try again.'}:{needsLogin:true}),30000);
    inspect();
   });
  },args:[SCHOOL_MAILBOX,item.messageId]});
  if(!result?.text)throw Error('The complete email could not be read.');
  return result.text;
 }finally{await close();}
}

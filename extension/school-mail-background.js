importScripts('school-mail-store.js');
(()=>{
 const ORIGIN='https://mail.google.com',PERMISSION=ORIGIN+'/*',SCRIPT='unihub-school-mail-observer';
 const scripts=['school-mail-dom.js','school-mail-observer.js'];
 const mailbox='student@example.invalid';
 let enabling;
 async function enable(){
  if(enabling)return enabling;
  enabling=(async()=>{
   if(!await chrome.permissions.contains({origins:[PERMISSION]}))return false;
   const registered=await chrome.scripting.getRegisteredContentScripts({ids:[SCRIPT]});
   if(!registered.length)await chrome.scripting.registerContentScripts([{id:SCRIPT,matches:[ORIGIN+'/mail/*'],js:scripts,runAt:'document_idle',persistAcrossSessions:true}]);
   const tabs=await chrome.tabs.query({url:ORIGIN+'/mail/*'});
   await Promise.all(tabs.map(tab=>chrome.scripting.executeScript({target:{tabId:tab.id},files:scripts}).catch(()=>{})));
   return true;
  })();
  try{return await enabling;}finally{enabling=null;}
 }
 function validated(snapshot,sender){
  if(sender.id!==chrome.runtime.id||!sender.tab||sender.frameId!==0)return false;
  let url;try{url=new URL(sender.url);}catch{return false;}
  if(url.origin!==ORIGIN||!/^\/mail\//.test(url.pathname)||snapshot?.mailbox!==mailbox||!Array.isArray(snapshot.items)||snapshot.items.length>200)return false;
  const base=ORIGIN+url.pathname;
  if(snapshot.inboxUrl!==base+'#inbox')return false;
  const limits={title:500,sender:300,snippet:1200,dateLabel:150};
  return new Set(snapshot.items.map(item=>item?.id)).size===snapshot.items.length&&snapshot.items.every(item=>item&&/^[a-f0-9]{1,40}$/.test(item.id)&&/^[a-f0-9]{1,40}$/.test(item.messageId)&&item.url===base+'#inbox/'+item.id&&Object.entries(limits).every(([key,max])=>typeof item[key]==='string'&&item[key].length<=max));
 }
 chrome.runtime.onMessage.addListener((message,sender,reply)=>{
  if(message?.type==='school-mail-enable-observer'){
   if(sender.id!==chrome.runtime.id||!sender.url?.startsWith(chrome.runtime.getURL('hub.html')))return;
   enable().then(enabled=>reply({enabled}),()=>reply({error:'Automatic school mail updates could not be enabled. Try Refresh again.'}));return true;
  }
  if(message?.type!=='school-mail-snapshot'||!validated(message.snapshot,sender))return;
  globalThis.uniHubSchoolMailStore.merge(message.snapshot).then(()=>reply({saved:true}),()=>reply({saved:false}));return true;
 });
 chrome.runtime.onStartup.addListener(()=>{enable().catch(()=>{});});
 chrome.runtime.onInstalled.addListener(()=>{enable().catch(()=>{});});
 chrome.permissions.onAdded.addListener(permissions=>{if(permissions.origins?.some(origin=>origin===PERMISSION))enable().catch(()=>{});});
})();

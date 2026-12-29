// Loaded by extension pages and the service worker; all inbox merges share one lock.
(()=>{
 const STORE='uniHubSchoolMailV1';
 async function merge(result){
  return navigator.locks.request(STORE,async()=>{
   const saved=(await chrome.storage.local.get(STORE))[STORE]||{version:1,items:[],read:{}};
   if(saved.version!==1||!Array.isArray(saved.items)||!saved.read||typeof saved.read!=='object')throw Error('Saved announcements need a newer Uni Hub version.');
   const previousKeys=new Set(saved.items.map(item=>`${item.id}:${item.messageId}`));
   const newMails=result.items.filter(item=>!previousKeys.has(`${item.id}:${item.messageId}`)).length;
   const currentIds=new Set(result.items.map(item=>item.id));
   const ordered=[...result.items,...saved.items.filter(item=>!currentIds.has(item.id))];
   const currentKeys=new Set(ordered.map(item=>`${item.id}:${item.messageId}`));
   const read=Object.fromEntries(Object.entries(saved.read).filter(([key])=>currentKeys.has(key)));
   if(JSON.stringify(saved.items)===JSON.stringify(ordered)&&JSON.stringify(saved.read)===JSON.stringify(read)&&saved.inboxUrl===result.inboxUrl)return {newMails:0};
   await chrome.storage.local.set({[STORE]:{...saved,items:ordered,read,inboxUrl:result.inboxUrl,fetchedAt:new Date().toISOString()}});
   return {newMails};
  });
 }
 globalThis.uniHubSchoolMailStore={merge};
})();

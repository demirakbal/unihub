importScripts('school-mail-background.js');
// Only extension pages can request fixed native lifecycle operations.
const HOST_PROTOCOL=30;
let host=null,nextId=0;
const pending=new Map();
function connect(){
 if(host)return host;
 const port=chrome.runtime.connectNative('com.demir.unihub.tutor');host=port;
 port.onMessage.addListener(message=>{
  if(port.restarting)return;
  if(message.event==='state'){chrome.runtime.sendMessage({type:'tutor-lifecycle-state',...message}).catch(()=>{});return;}
  const entry=pending.get(message.id);if(entry?.port===port){pending.delete(message.id);clearTimeout(entry.timer);entry.resolve(message);}
 });
 port.onDisconnect.addListener(()=>{
  const detail=chrome.runtime.lastError?.message;
  if(host===port)host=null;
  for(const [id,entry] of pending){if(entry.port!==port)continue;clearTimeout(entry.timer);entry.resolve({state:'error',message:detail?'The ChatGPT helper is unavailable. Reload Uni Hub or check the helper installation.':'The ChatGPT connection closed. Send a question to reconnect.'});pending.delete(id);}
  if(!port.restarting)chrome.runtime.sendMessage({type:'tutor-lifecycle-state',state:'error',message:detail?`ChatGPT helper connection failed: ${detail}`:'The ChatGPT helper connection closed. Send a question to reconnect.'}).catch(()=>{});
 });
 return port;
}
async function request(action,theme,retry=true){
 const port=connect(),id=++nextId;
 const result=await new Promise(resolve=>{
  const timer=setTimeout(()=>{pending.delete(id);resolve({state:'error',message:'The ChatGPT helper did not respond. Reload Uni Hub to stop its process and try again.'});},75000);
  pending.set(id,{port,resolve,timer});
  try{port.postMessage({id,action,theme});}catch{pending.delete(id);clearTimeout(timer);resolve({state:'error',message:'The ChatGPT helper could not be opened. Your saved data is unchanged.'});}
 });
 if(retry&&['status','start'].includes(action)&&result.bridgeKey&&result.protocolVersion!==HOST_PROTOCOL&&pending.size===0){
  port.restarting=true;if(host===port)host=null;
  // Closing the native port ends only this helper; saved credentials remain on disk.
  await new Promise(resolve=>{let finished=false;const done=()=>{if(finished)return;finished=true;resolve();};port.onDisconnect.addListener(done);port.disconnect();setTimeout(done,500);});
  await new Promise(resolve=>setTimeout(resolve,150));
  return request(action,theme,false);
 }
 return result;
}
chrome.runtime.onMessage.addListener((message,sender,reply)=>{
 if(message?.type!=='tutor-lifecycle')return;
 if(sender.id!==chrome.runtime.id||!sender.url?.startsWith(chrome.runtime.getURL('hub.html'))||!['start','stop','status','disconnect'].includes(message.action))return;
 request(message.action,message.theme==='dark'?'dark':'light').then(result=>{reply(result);chrome.runtime.sendMessage({type:'tutor-lifecycle-state',...result}).catch(()=>{});}).catch(()=>reply({state:'error',message:'The ChatGPT helper could not be opened. Your saved data is unchanged.'}));
 return true;
});

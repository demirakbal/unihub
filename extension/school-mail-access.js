const origin='https://mail.google.com';
const access={origins:[origin+'/*']};
const problem=(message,action)=>Object.assign(new Error(message),{mailAction:action});
const permissionError=()=>problem('Uni Hub needs permission to read school mail on mail.google.com. Your saved announcements are still here.','allow');
const loginError=()=>problem('Open Gmail and sign in with your school account, then return to Uni Hub.','reconnect');
const blockedError=()=>problem('The browser blocked access to Gmail. Check Uni Hub’s site access for mail.google.com and reconnect your school account.','reconnect');

export async function requestSchoolMailAccess(){
 if(!chrome.runtime.getManifest().optional_host_permissions?.includes(access.origins[0])){
  throw Error('Reload the Uni Hub extension and reopen the dashboard to enable school mail.');
 }
 let granted;
 try{granted=await chrome.permissions.request(access);}catch{throw permissionError();}
 if(!granted)throw permissionError();
 return true;
}

async function requireAccess(){
 if(!await chrome.permissions.contains(access))throw permissionError();
}

// With Gmail-only access a redirect to Google sign-in or university SSO can
// leave tab.url unavailable. Never request access to the login page itself.
async function checkPage(tabId){
 await requireAccess();
 const tab=await chrome.tabs.get(tabId).catch(()=>null);
 if(!tab)throw Error('The Gmail tab closed. Try again.');
 if(!tab.url||!tab.url.startsWith(origin+'/mail/'))throw loginError();
}

export async function readGmail(tabId,script){
 await checkPage(tabId);
 let replies;
 try{replies=await chrome.scripting.executeScript({...script,target:{tabId}});}
 catch(error){
  // The page can redirect or lose its permission between checking and injection.
  await checkPage(tabId);
  if(/cannot access|permission|not allowed|blocked/i.test(error.message))throw blockedError();
  throw Error('Gmail could not finish loading. Try again.');
 }
 const result=replies[0]?.result;
 if(result?.needsLogin)throw loginError();
 if(result?.error)throw Error(result.error);
 return result;
}

export async function openSchoolMailReader(url){
 await requireAccess();
 const tab=await chrome.tabs.create({url,active:false});
 const close=()=>chrome.tabs.remove(tab.id).catch(()=>{});
 try{
  await new Promise((resolve,reject)=>{
   function finish(error){
    clearTimeout(timer);
    chrome.tabs.onUpdated.removeListener(updated);
    chrome.tabs.onRemoved.removeListener(removed);
    if(error)reject(error);else resolve();
   }
   function updated(id,change){if(id===tab.id&&change.status==='complete')finish();}
   function removed(id){if(id===tab.id)finish(Error('The Gmail tab closed. Try again.'));}
   const timer=setTimeout(()=>finish(problem('Gmail took too long to open. Check your school sign-in.','reconnect')),30000);
   chrome.tabs.onUpdated.addListener(updated);
   chrome.tabs.onRemoved.addListener(removed);
   chrome.tabs.get(tab.id).then(current=>{if(current.status==='complete')finish();},()=>removed(tab.id));
  });
  return {tab,close};
 }catch(error){await close();throw error;}
}

// The interactive tab belongs to the student. Do not inject a script, monitor
// credentials or close this tab. Refresh once when the dashboard is visible.
let stopWaiting;
export async function openSignIn(inbox,onReturn){
 stopWaiting?.();
 let away=document.hidden;
 function stop(){
  document.removeEventListener('visibilitychange',changed);
  if(stopWaiting===stop)stopWaiting=null;
 }
 function changed(){
  if(document.hidden){away=true;return;}
  if(away){stop();onReturn();}
 }
 stopWaiting=stop;
 document.addEventListener('visibilitychange',changed);
 const chooser=new URL('https://accounts.google.com/AccountChooser');
 chooser.searchParams.set('continue',inbox);
 try{await chrome.tabs.create({url:chooser.href,active:true});}
 catch{stop();throw Error('Could not open Gmail. Open your school inbox and refresh Announcements.');}
}

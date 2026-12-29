import {readLibrary, LIBRARY_KEY} from './library.js';
import {discoverEnrollmentPage} from './adapter.js';
function cleanCourses(items) {
  if (!Array.isArray(items) || items.length > 5000) throw new Error('This file does not contain a supported course list.');
  const found = new Map();
  for (const c of items) {
    if (!c || !/^[1-9][0-9]{0,17}$/.test(c.courseKey) || typeof c.name !== 'string' || !c.name.trim() || c.name.length > 500 || typeof c.pinned !== 'boolean') throw new Error('Some course details are invalid. Nothing was changed.');
    const url = `https://brightspace.rug.nl/d2l/home/${c.courseKey}`;
    if (c.url !== url) throw new Error('A course link is invalid. Nothing was changed.');
    found.set(c.courseKey, { courseKey: c.courseKey, name: c.name.trim(), url, pinned: c.pinned });
  }
  return [...found.values()];
}

export async function connectBrightspace(courseKey='') {
  if(courseKey&&!/^[1-9][0-9]{0,17}$/.test(courseKey))throw Error('Choose a valid course.');
  const tabs=await chrome.tabs.query({url:'https://brightspace.rug.nl/*'});
  const candidates=courseKey?tabs.filter(tab=>{
    try{
      const url=new URL(tab.url);
      return url.pathname===`/d2l/home/${courseKey}`||url.pathname===`/d2l/le/lessons/${courseKey}`||url.pathname.startsWith(`/d2l/le/lessons/${courseKey}/`);
    }catch{return false;}
  }):tabs;
  const tab=candidates.find(t=>t.status==='complete')||candidates[0]||await chrome.tabs.create({url:`https://brightspace.rug.nl/d2l/home${courseKey?'/'+courseKey:''}`,active:false});
  if(tab.status!=='complete')await new Promise((resolve,reject)=>{
    const timeout=setTimeout(()=>finish(Error('Brightspace took too long to open. Try Fetch courses again.')),30000);
    function finish(error){clearTimeout(timeout);chrome.tabs.onUpdated.removeListener(updated);chrome.tabs.onRemoved.removeListener(removed);error?reject(error):resolve();}
    function updated(id,change){if(id===tab.id&&change.status==='complete')finish();}
    function removed(id){if(id===tab.id)finish(Error('The Brightspace connection was closed. Try Fetch courses again.'));}
    chrome.tabs.onUpdated.addListener(updated);chrome.tabs.onRemoved.addListener(removed);
    chrome.tabs.get(tab.id).then(t=>{if(t.status==='complete')finish();},finish);
  });
  const current=await chrome.tabs.get(tab.id);
  if(!current.url?.startsWith('https://brightspace.rug.nl/')){
    await chrome.tabs.update(tab.id,{active:true});
    throw Error('Finish signing in to Brightspace in the opened tab, then retry here.');
  }
  return tab.id;
}
export async function fetchCourses(tabId,progress=()=>{}) {
  const tab={id:tabId};
  const foundMap=new Map();
  const seen=new Set();
  let bookmark='';
  let complete=false;
  const started=Date.now();
  for(let page=0;page<100 && Date.now()-started<60000;page++) {
    let result;
    try { result=(await chrome.scripting.executeScript({target:{tabId:tab.id},world:'MAIN',func:discoverEnrollmentPage,args:[bookmark]}))[0]?.result; }
    catch { throw new Error('Brightspace is not ready. Try Fetch courses again. Your saved courses are unchanged.'); }
    if (!result || result.error) {
      if(result?.error==='AUTH_REQUIRED')await chrome.tabs.update(tab.id,{active:true});
      const message=result?.error==='AUTH_REQUIRED'?'Brightspace could not share the full list. Sign in again and retry.':result?.error==='RATE_LIMITED'?'Brightspace needs a break. Try again later.':'The full course list is unavailable right now. Try again later.';
      throw new Error(message+' Your saved courses and pins are unchanged.');
    }
    for(const course of cleanCourses(result.courses))foundMap.set(course.courseKey,course);
    if(foundMap.size>5000)throw new Error('The course list is too large to finish safely. Your saved courses are unchanged.');
    progress(`Found ${foundMap.size} courses so far…`);
    if(result.more===false){complete=true;break;}
    if(result.more!==true || typeof result.bookmark!=='string' || seen.has(result.bookmark))throw new Error('Brightspace repeated a page. Your saved courses are unchanged. Please try again.');
    seen.add(result.bookmark);bookmark=result.bookmark;
  }
  if(!complete)throw new Error('The full list took too long. Your saved courses are unchanged. Try again later.');

  return navigator.locks.request('uni-hub-course-discovery',async()=>{
    const state=await readLibrary();
    const merged=new Map(cleanCourses(state.courses).map(c=>[c.courseKey,c]));
    const found=[...foundMap.values()];
    for(const c of found){const old=merged.get(c.courseKey);merged.set(c.courseKey,{...c,name:c.name===`Course ${c.courseKey}`&&old?old.name:c.name,pinned:old?.pinned??false});}
    const next={...state,courses:cleanCourses([...merged.values()]),lastDiscovery:new Date().toISOString(),lastDiscoveryCount:found.length,discoveryCoverage:'complete-accessible-enrollments'};
    await chrome.storage.local.set({[LIBRARY_KEY]:next});return next;
  });
}

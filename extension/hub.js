import {reviewBrains} from './brain-retention.js';
import {renderPinnedNavigation as renderSharedPinnedNavigation} from './sidebar-navigation.js';
import { readLibrary, setPin, readWorkspace, addNote } from './library.js';
import { readSources } from './sources.js';
import { renderSources } from './source-view.js';
import { renderMaterials } from './material-view.js';
import { setTutorCourse } from './tutor.js';
import {courseHref,courseKeyFromHash,registerCourseRoutes} from './course-routes.js';
const $=id=>document.getElementById(id);
let library={courses:[]}; let current=null; let generation=0; let busy=false;
let sourceRecord={version:1,items:[]};
let materialsModule;

const drafts=new Map();
let draftCourse=null;
function rememberDraft(){if(draftCourse)drafts.set(draftCourse,{title:$('note-title').value,text:$('note-text').value});}
const say=(text,error=false)=>{$('status').textContent=text;$('status').dataset.error=String(error);};
async function togglePin(course){
  await setPin(course.courseKey,!course.pinned);
  await refresh();
  say(course.pinned?'Unpinned. Your course materials and chats are saved.':'Pinned. Saved on this device.');
  if(course.pinned)await reviewBrains([{...course,pinned:false}],say);
}
function card(course,{showPin=true}={}){
  const el=document.createElement('article');el.className=`card${course.pinned?' pinned':''}`;
  const icon=document.createElement('span');icon.className='initial';icon.textContent=course.name.slice(0,1).toUpperCase();
  const link=document.createElement('a');link.href=courseHref(course);link.textContent=course.name.split(',')[0];
  const pin=document.createElement('button');pin.type='button';pin.textContent=course.pinned?'★ Pinned':'☆ Pin course';pin.setAttribute('aria-pressed',String(course.pinned));pin.setAttribute('aria-label',`${course.pinned?'Unpin':'Pin'} ${course.name}`);pin.dataset.key=course.courseKey;
  pin.onclick=async()=>{pin.disabled=true;try{await togglePin(course);document.querySelector(`[data-key="${course.courseKey}"]`)?.focus();}catch(e){say(e.message,true);pin.disabled=false;}};
  el.append(icon,link);if(showPin)el.append(pin);return el;
}
function list(target,courses,message){target.replaceChildren();for(const c of courses)target.append(card(c));if(!courses.length){const p=document.createElement('p');p.className='empty';p.textContent=message;target.append(p);}}
function overview(){
  const sorted=[...library.courses].sort((a,b)=>Number(b.pinned)-Number(a.pinned)||a.name.localeCompare(b.name));
  $('total').textContent=sorted.length;$('pinned-count').textContent=sorted.filter(c=>c.pinned).length;
  const pinned=$('pinned');pinned.replaceChildren();
  for(const course of sorted.filter(c=>c.pinned))pinned.append(card(course,{showPin:false}));
  const add=document.createElement('a');add.href='#courses';add.className='card pin-add';add.setAttribute('aria-label','Choose a course to pin');add.title='Choose a course to pin';
  const plus=document.createElement('span');plus.textContent='+';plus.setAttribute('aria-hidden','true');add.append(plus);pinned.append(add);
  const query=$('search').value.trim().toLowerCase();
  list($('library'),sorted.filter(c=>c.name.toLowerCase().includes(query)),query?'No matching courses. Try another name.':'Your library is empty. Open Brightspace and find your courses using the Uni Hub extension.');
}
function renderPinnedNavigation(){renderSharedPinnedNavigation(library.courses,{dashboard:true});}

async function route(){
  renderPinnedNavigation();
  rememberDraft();
  const token=++generation,viewHash=location.hash.split('?')[0];const routeKey=courseKeyFromHash();const match=Boolean(location.hash&&!['#','#courses','#pinned-section','#materials'].includes(viewHash));
  current=routeKey?library.courses.find(c=>c.courseKey===routeKey):null;
  if(current&&location.hash!==courseHref(current)){
   const previous=location.hash,next=courseHref(current);
   try{if(sessionStorage.getItem('uniHubTutorFullscreen')===previous)sessionStorage.setItem('uniHubTutorFullscreen',next);}catch{}
   history.replaceState(null,'',next);renderPinnedNavigation();
  }
  const nextKey=current?.courseKey??null;
  setTutorCourse(nextKey);
  if(nextKey!==draftCourse){
    draftCourse=nextKey;const draft=drafts.get(nextKey);
    $('note-title').value=draft?.title??'';$('note-text').value=draft?.text??'';
    $('source-search').value='';
  }
  const choosing=location.hash==='#courses',collecting=viewHash==='#materials';
  $('materials-view').hidden=!collecting;
  $('materials-link').toggleAttribute('aria-current',collecting);if(collecting)$('materials-link').setAttribute('aria-current','page');
  $('overview').hidden=Boolean(current)||choosing||collecting;$('workspace').hidden=!current;$('courses').hidden=!choosing;
  if(collecting){materialsModule??=import('./materials.js').catch(error=>{materialsModule=null;throw error;});const materials=await materialsModule;if(token!==generation)return;const selected=new URLSearchParams(location.hash.split('?')[1]||'').get('course');if(selected)await materials.openCourseMaterials(selected);return;}
  if(!current){overview();if(match)say('That course is not in your library.',true);return;}
  const course=current,courseTitle=course.name.split(',')[0];
  renderMaterials($('study-materials'),course.courseKey);
  $('course-title').textContent=courseTitle;
  $('tutor-title').textContent=courseTitle.replace(/\s*\[semester\b[^\]]*\]/gi,'').trim()+' Tutor';
  $('course-source').href=course.url;
  $('review-brain').hidden=course.pinned!==false;
  $('course-pin').textContent=course.pinned?'★ Pinned':'☆ Pin this course';$('course-pin').setAttribute('aria-pressed',String(course.pinned));
  $('notes').replaceChildren();$('sources').replaceChildren();sourceRecord={version:1,items:[]};$('source-search').disabled=true;$('content-state').textContent='Opening saved sources…';
  const [notesResult,sourcesResult]=await Promise.allSettled([readWorkspace(course.courseKey),readSources(course.courseKey)]);if(token!==generation)return;
  if(sourcesResult.status==='fulfilled'){
    sourceRecord=sourcesResult.value;$('source-search').disabled=false;const count=sourceRecord.items.length;
    $('content-state').textContent=count?`${count} saved ${count===1?'source':'sources'} · Selected excerpts, kept separately from study materials.`:'No course sources saved yet. Collection is always your choice.';
    renderSources($('sources'),sourceRecord,$('source-search').value);
  }else{$('content-state').textContent='Saved sources could not be opened. Your stored information has not been changed.';say(sourcesResult.reason.message,true);}
  if(notesResult.status==='rejected')throw notesResult.reason;
  const workspace=notesResult.value;
  if(!workspace.notes.length){const empty=document.createElement('p');empty.textContent='No personal notes yet.';$('notes').append(empty);}
  for(const note of workspace.notes){const item=document.createElement('article');item.className='note';const h=document.createElement('h3');h.textContent=note.title;const text=document.createElement('p');text.textContent=note.text;const time=document.createElement('small');time.textContent=`Personal note · ${new Date(note.savedAt).toLocaleDateString()}`;item.append(h,text,time);$('notes').append(item);}
  // Keep readable notes available, but prevent callers from announcing success.
  if(sourcesResult.status==='rejected')throw sourcesResult.reason;
}
async function refresh(){library=await readLibrary();registerCourseRoutes(library.courses);await route();}
$('search').oninput=overview;
$('source-search').oninput=()=>renderSources($('sources'),sourceRecord,$('source-search').value);
$('review-brain').onclick=()=>{if(current)reviewBrains([current],say,{manual:true});};
$('course-pin').onclick=async()=>{if(!current||busy)return;busy=true;$('course-pin').disabled=true;try{await togglePin(current);}catch(e){say(e.message,true);}finally{busy=false;$('course-pin').disabled=false;}};
$('note-form').onsubmit=async e=>{
  e.preventDefault();if(!current||busy)return;
  const key=current.courseKey,title=$('note-title').value.trim(),text=$('note-text').value.trim();
  if(!title||!text){say('Add a title and some text first.',true);return;}
  busy=true;const button=e.submitter??$('note-form').querySelector('button');button.disabled=true;
  try{
    await addNote(key,title,text);
    const draft=drafts.get(key);
    if(draft?.title.trim()===title&&draft?.text.trim()===text)drafts.delete(key);
    if(draftCourse===key&&$('note-title').value.trim()===title&&$('note-text').value.trim()===text)$('note-form').reset();
    say('Note saved on this device. It will stay here if you unpin this course.');
  }catch(e){say('Could not save this note. Your text is still here. Please try again.',true);return;}
  finally{busy=false;button.disabled=false;}
  await route().catch(()=>say('Your note was saved, but the workspace could not refresh. Reopen the course to view it.',true));
};
window.addEventListener('hashchange',()=>{route().catch(e=>say(e.message,true));});
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&Object.keys(changes).some(k=>k==='uniHubCoursesV1'||k.startsWith('pin:')||k.startsWith('workspace:')||k.startsWith('sources:')))refresh().catch(e=>say(e.message,true));});
const initialLibrary=refresh().then(()=>say('Your library is ready. Materials stay saved here; asking the tutor sends selected evidence to ChatGPT.'));
window.uniHubStartup?.track('library',initialLibrary);
initialLibrary.catch(e=>say(e.message,true));
// A hidden dashboard must not capture focus or block another tab's review.
function reviewOldBrains(){
 if(document.hidden){
  document.addEventListener('visibilitychange',reviewOldBrains,{once:true});
  return;
 }
 reviewBrains(library.courses,say);
}
window.addEventListener('uni-hub-ready',reviewOldBrains,{once:true});

const materialUpdates=new BroadcastChannel('uni-hub-materials');
materialUpdates.onmessage=event=>{if(current?.courseKey===event.data?.courseKey)renderMaterials($('study-materials'),current.courseKey);};

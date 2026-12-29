import {brainOverview} from './brain-view.js';
import './announcements-ui.js';
import './chat-sidebar-resize.js';
import {courseKeyFromHash} from './course-routes.js';
import {renderCalendar as renderHome} from './calendar.js';
import {materialCategory,materialTopics,brainIssues} from './tutor-brain.js';
import {visualFormat} from './visual-source.js';
import {courseBrainItems,desktopBrainState} from './desktop-brain.js';
import {brainUpdateState,deleteAndUpdateBrain,resumeBrainUpdate} from './brain-maintenance.js';
const $=id=>document.getElementById(id);
$('pinned-stat-link').addEventListener('click',event=>{
 event.preventDefault();
 $('pinned-section').scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});
});
const el=(tag,text,className)=>{const n=document.createElement(tag);n.textContent=text;if(className)n.className=className;return n;};
const courseKey=()=>courseKeyFromHash();
const DEADLINES='uniHubDeadlinesV1';
let brainRevision=0;

async function renderBrain(){
 const key=courseKey(),revision=++brainRevision;const target=$('brain-list');$('brain-empty').hidden=true;target.replaceChildren();$('brain-count').textContent='';if(!key)return;
 target.append(el('p','Opening saved materials…'));
 try{const [items,desktop,maintenance]=await Promise.all([courseBrainItems(key),desktopBrainState(key),brainUpdateState(key)]);if(revision!==brainRevision||key!==courseKey())return;
  const versions=items.map(i=>i.versions.at(-1)).filter(Boolean);
  target.replaceChildren();$('brain-count').textContent=`· ${versions.length} saved ${versions.length===1?'source':'sources'}`;
  const {box,state}=await brainOverview(key,items);
  if(revision!==brainRevision||key!==courseKey())return;
  target.append(box);$('brain-count').textContent+=' · '+state;
  if(desktop.folder){
   const location=el('p','Local Path: ','panel-hint'),link=el('a',desktop.folder),error=el('span','');
   link.href='#';link.setAttribute('aria-label',`Reveal ${desktop.folder} in Finder`);error.setAttribute('role','status');
   let opening=false;
   link.onclick=async event=>{
    event.preventDefault();if(opening)return;opening=true;link.setAttribute('aria-busy','true');error.textContent='';
    try{const {connectBrain,brainClient}=await import('./brain-client.js');const bridgeKey=await connectBrain();await brainClient(key,bridgeKey).folder({action:'reveal'});}
    catch(cause){error.textContent=' '+(cause.message||'Could not reveal the folder in Finder.');}
    finally{opening=false;link.removeAttribute('aria-busy');}
   };
   location.append(link,error);target.append(location);
  }
  if(maintenance&&maintenance.status!=='complete'){
   const message=el('p',maintenance.message,'panel-hint');message.id='brain-maintenance-status';message.setAttribute('role','status');target.append(message);
   const retry=el('button','Resume Brain update');retry.type='button';retry.onclick=async()=>{retry.disabled=true;try{await resumeBrainUpdate(key,{onProgress:text=>{if(courseKey()===key){const status=$('brain-maintenance-status');if(status)status.textContent=text;}}});}catch(error){if(courseKey()===key){const status=$('brain-maintenance-status');if(status)status.textContent=error.message;}}finally{retry.disabled=false;await renderBrain();}};target.append(retry);
  }
  const unsupportedWarnings=desktop.warnings.filter(warning=>warning.includes(': unsupported search format, kept on Desktop.'));
  for(const warning of desktop.warnings)if(!unsupportedWarnings.includes(warning))target.append(el('p',warning,'panel-hint'));
  for(const missing of desktop.missing||[]){
   const removeMissing=el('button',`Confirm removal: ${missing.path}`);removeMissing.type='button';
   removeMissing.onclick=async()=>{removeMissing.disabled=true;try{await deleteAndUpdateBrain(key,missing.sourceKey,{onProgress:text=>{if(courseKey()===key){const status=$('brain-maintenance-status');if(status)status.textContent=text;}}});}catch(error){if(courseKey()===key){const status=$('brain-maintenance-status');if(status)status.textContent=error.message;}}finally{if(courseKey()===key)await renderBrain();}};target.append(removeMissing);
  }
  $('brain-empty').hidden=Boolean(versions.length);
  const groups=new Map();
  for(const v of versions){const category=materialCategory(v);if(!groups.has(category))groups.set(category,[]);groups.get(category).push(v);}
  for(const [category,entries] of [...groups].sort(([a],[b])=>a.localeCompare(b))){
   const group=el('details','','brain-category');group.open=true;group.append(el('summary',`${category} · ${entries.length}`));
   for(const v of entries){
    const item=el('div','','brain-item'),body=el('div','');
    const segments=[...(v.extraction?.segments||[]),...(v.ocr?.segments||[])];
    const availableText=Boolean(v.text||segments.some(s=>s.text?.trim()));
    const supported=Boolean(v.fileId&&(visualFormat(v)||/\.(pptx|docx|epub|txt|md|csv)$/i.test(v.fileName||v.title||'')));
    const status=availableText?`Searchable${segments.length?` · ${segments.length} pages/sections`:''}`:supported?'Prepared locally when you ask':'Reference only · contents not saved or unsupported';
    body.append(el('strong',v.title),el('small',status));
    const issue=brainIssues(key).find(e=>e.versionId===v.id);if(issue)body.append(el('small',`Unavailable for search: ${issue.reason}`));
    const topics=materialTopics(v);if(topics.length)body.append(el('small',`Topics: ${topics.join(' · ')}`));
    if(v.extraction?.warnings?.length)body.append(el('small',v.extraction.warnings.join(' ')));
    if(/\.pptx$/i.test(v.fileName||v.title||''))body.append(el('small','Slide text and OCR are searchable. Save a PDF export for original slide diagrams.'));
    const source=items.find(i=>i.versions.at(-1)?.id===v.id);
    const remove=el('button','Delete');remove.type='button';remove.setAttribute('aria-label',`Delete ${v.title} from Tutor’s brain`);
    remove.onclick=()=>{
     const confirmation=el('div','','brain-delete-confirmation');
     confirmation.append(el('p','Remove this material from Tutor’s Brain? Its local original will move to a recoverable archive. Brain will update using the remaining selected materials and saved chat history.'));
     const confirm=el('button','Delete material'),cancel=el('button','Cancel');confirm.type=cancel.type='button';
     cancel.onclick=()=>{confirmation.remove();remove.hidden=false;remove.focus();};
     confirm.onclick=async()=>{confirm.disabled=cancel.disabled=true;try{await deleteAndUpdateBrain(key,source.sourceKey,{onProgress:text=>{if(courseKey()===key){const status=$('brain-maintenance-status');if(status)status.textContent=text;}}});if(courseKey()===key){await renderBrain();$('brain-refresh').focus();}}catch(error){confirmation.append(el('p',error.message));confirm.disabled=cancel.disabled=false;}};
     confirmation.append(confirm,cancel);body.append(confirmation);remove.hidden=true;cancel.focus();
    };
    const preview=el('button','Preview');preview.type='button';preview.setAttribute('aria-label',`Preview ${v.fileName||v.title}`);
    const previewError=el('small','');previewError.setAttribute('role','status');previewError.hidden=true;body.append(previewError);
    preview.onclick=async()=>{
     preview.disabled=true;preview.textContent='Loading…';previewError.hidden=true;
     try{
      const [{readMaterialFile},{openDocumentPreview}]=await Promise.all([import('./material-store.js'),import('./tutor-image-preview.js')]);
      const blob=v.fileId?await readMaterialFile(v.fileId):null;
      const text=[v.text||segments.map(s=>s.text).filter(Boolean).join('\n\n'),...(v.links||[]).map(link=>`${link.title||'Linked material'}: ${link.url}`),v.reference?`Linked resource: ${v.reference}`:''].filter(Boolean).join('\n\n');
      const name=v.fileName||v.title||'Course material';
      if(v.fileId&&!blob&&!text)throw Error('The saved original is unavailable. Restore it or refresh Brain to check the local file.');
      const file=blob?new File([blob],name,{type:v.mime||blob.type}):new File([text||'This material is a reference only; no readable content was saved.'],/\.(txt|md|markdown)$/i.test(name)?name:`${name}.txt`,{type:'text/plain'});
      if(key!==courseKey()||!preview.isConnected)return;
      openDocumentPreview(file,{fallbackText:text,clickableLinks:true});
     }catch(error){if(preview.isConnected){previewError.textContent=error.message||'The preview could not be opened.';previewError.hidden=false;}}
     finally{preview.disabled=false;preview.textContent='Preview';}
    };
    const actions=el('span','','brain-material-actions');actions.append(preview,remove);
    item.append(body,actions);group.append(item);
   }
   target.append(group);
  }
  target.append(el('p','Choose Course only or Selected materials for answers with saved citations. Public browsing requires Web enabled. Use Refresh Brain after editing files on the Desktop.','panel-hint'));
  for(const warning of unsupportedWarnings)target.append(el('p',warning,'panel-hint'));
 }catch{if(revision===brainRevision)target.replaceChildren(el('p','Saved materials could not be opened. Reopen this course to try again.'));}
}
$('brain-add-material').onclick=()=>{const key=courseKey();if(key)location.hash='#materials?course='+encodeURIComponent(key);};
$('brain-refresh').onclick=()=>window.dispatchEvent(new Event('tutor-sync-desktop'));
$('tutor-brain').addEventListener('toggle',()=>{if($('tutor-brain').open)renderBrain();});
window.addEventListener('tutor-brain-updated',renderBrain);
document.addEventListener('click',event=>{
 for(const menu of document.querySelectorAll('.conversation-actions[open]')){
  const deleteButton=event.target.closest('.conversation-menu button');
  if(deleteButton&&menu.contains(deleteButton))continue;
  // Prevent the open menu's own summary from toggling it back open.
  if(menu.querySelector('summary').contains(event.target))event.preventDefault();
  menu.open=false;
 }
},true);
const titleAnimations=new Map(),titleFadeTimers=new Map();
function stopTitleScroll(title){titleAnimations.get(title)?.cancel();titleAnimations.delete(title);clearTimeout(titleFadeTimers.get(title));titleFadeTimers.delete(title);delete title.dataset.scrolling;}
function scrollTitle(title){
 stopTitleScroll(title);const text=title.firstElementChild,overflow=text.scrollWidth-(title.clientWidth-parseFloat(getComputedStyle(title).paddingLeft));
 if(overflow<=0||matchMedia('(prefers-reduced-motion:reduce)').matches)return;
 const distance=overflow+26; // Let the final letters move fully past the fade.
 const duration=Math.max(3000,distance/28*1000+1000),pause=200/duration;
 const animation=text.animate([{transform:'translateX(0)',offset:0},{transform:'translateX(0)',offset:pause},{transform:`translateX(-${distance}px)`,offset:1-pause},{transform:`translateX(-${distance}px)`,offset:1}],{duration,iterations:Infinity,direction:'alternate',easing:'linear'});
 titleAnimations.set(title,animation);
 titleFadeTimers.set(title,setTimeout(()=>{title.dataset.scrolling='true';titleFadeTimers.delete(title);},200));
}
const conversationTitleObserver=new ResizeObserver(entries=>{
 for(const {target} of entries){target.dataset.truncated=String(target.firstElementChild.scrollWidth>target.clientWidth-parseFloat(getComputedStyle(target).paddingLeft));if(target.closest('.conversation-row').matches(':hover'))scrollTitle(target);else stopTitleScroll(target);}
});
$('chat-search').oninput=renderConversations;
function renderConversations(){
 conversationTitleObserver.disconnect();
 for(const title of titleAnimations.keys())stopTitleScroll(title);
 const select=$('tutor-conversations'),target=$('conversation-list');target.replaceChildren();
 const query=$('chat-search').value.trim().toLowerCase();
 for(const option of select.options){
  if(query&&!option.textContent.toLowerCase().includes(query)&&!window.uniHubChatMatch?.(option.value,query))continue;
  const row=el('div','','conversation-row'),button=el('button','','conversation-item');
  const title=el('span','','conversation-title');title.append(el('span',option.textContent,'conversation-title-text'));button.append(title);conversationTitleObserver.observe(title);
  row.addEventListener('pointerenter',()=>scrollTitle(title));row.addEventListener('pointerleave',()=>stopTitleScroll(title));
  button.addEventListener('focus',()=>{if(button.matches(':focus-visible'))scrollTitle(title);});button.addEventListener('blur',()=>stopTitleScroll(title));
  row.dataset.active=String(option.value===select.value);
  button.type='button';button.disabled=select.disabled;
  button.setAttribute('aria-current',String(option.value===select.value));
  button.onclick=()=>{select.value=option.value;select.dispatchEvent(new Event('change'));renderConversations();};
  const actions=el('details','','conversation-actions'),toggle=el('summary','⋯');
  toggle.setAttribute('aria-label',`Options for ${option.textContent}`);toggle.title='Chat options';
  const menu=el('div','','conversation-menu');
  const rename=el('button','Rename','conversation-rename');rename.type='button';rename.disabled=select.disabled;rename.setAttribute('aria-label',`Rename ${option.textContent}`);
  rename.onclick=()=>{actions.open=false;window.dispatchEvent(new CustomEvent('tutor-rename-chat',{detail:{id:option.value}}));};
  const remove=el('button','Delete','conversation-delete');remove.type='button';remove.disabled=select.disabled;
  remove.setAttribute('aria-label',`Delete ${option.textContent}`);
  remove.onclick=()=>{actions.open=false;window.dispatchEvent(new CustomEvent('tutor-delete-chat',{detail:{id:option.value}}));};
  menu.append(rename,remove);actions.append(toggle,menu);row.append(button,actions);target.append(row);
 }
}
new MutationObserver(renderConversations).observe($('tutor-conversations'),{childList:true,attributes:true,attributeFilter:['disabled']});
$('tutor-conversations').addEventListener('change',renderConversations);
let previousFocus=null;const inertElements=new Map();
function expand(value){
 const tutor=$('course-tutor');if(value===document.body.classList.contains('tutor-expanded'))return;
 try{if(value)sessionStorage.setItem('uniHubTutorFullscreen',location.hash);else sessionStorage.removeItem('uniHubTutorFullscreen');}catch{}
 document.body.classList.toggle('tutor-expanded',value);$('tutor-expand').querySelector('.tutor-expand-icon').textContent=value?'↙':'⤢';$('tutor-expand-label').textContent=value?'Exit full screen':'Full screen';$('tutor-expand').setAttribute('aria-pressed',String(value));
 if(value){previousFocus=document.activeElement;for(let current=tutor;current&&current!==document.body;current=current.parentElement){for(const sibling of current.parentElement.children){if(sibling!==current&&!['SCRIPT','LINK'].includes(sibling.tagName)){inertElements.set(sibling,sibling.inert);sibling.inert=true;}}}tutor.setAttribute('role','dialog');tutor.setAttribute('aria-modal','true');$('tutor-expand').focus();}
 else{for(const [element,old] of inertElements)element.inert=old;inertElements.clear();tutor.removeAttribute('role');tutor.removeAttribute('aria-modal');previousFocus?.focus();}
}
$('tutor-expand').onclick=()=>expand(!document.body.classList.contains('tutor-expanded'));
document.addEventListener('keydown',event=>{if(!document.body.classList.contains('tutor-expanded'))return;if(event.key==='Escape'){event.preventDefault();expand(false);}if(event.key==='Tab'){const focusable=[...$('course-tutor').querySelectorAll('button,select,textarea,input,summary,a[href],[tabindex]:not([tabindex="-1"])')].filter(n=>!n.disabled&&n.getClientRects().length);const first=focusable[0],last=focusable.at(-1);if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus();}else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus();}}});
window.addEventListener('hashchange',()=>{expand(false);$('tutor-brain').open=false;renderBrain();renderHome();});
chrome.storage.onChanged.addListener((changes,area)=>{if(area==='local'&&Object.keys(changes).some(k=>k===DEADLINES||k==='uniHubCalendarTypesV1'||k==='uniHubCoursesV1'||k.startsWith('pin:')||k.startsWith('sources:')||k.startsWith('uniHubDeletedBrainSources:'))){renderHome();if($('tutor-brain').open)renderBrain();}});
const updates=new BroadcastChannel('uni-hub-materials');updates.onmessage=event=>{if(event.data?.courseKey===courseKey())renderBrain();};
const initialDashboard=Promise.all([renderHome(),renderBrain()]);
window.uniHubStartup?.track('dashboard',initialDashboard);renderConversations();
window.addEventListener('uni-hub-routes-ready',()=>{renderBrain();try{if(courseKey()&&sessionStorage.getItem('uniHubTutorFullscreen')===location.hash)expand(true);}catch{}});

// Restore this tab’s fullscreen tutor after refreshing the same course.
try{if(courseKey()&&sessionStorage.getItem('uniHubTutorFullscreen')===location.hash)expand(true);}catch{}

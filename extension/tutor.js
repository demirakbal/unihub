import {lessonTarget,lessonMessages,studyLecture} from './brain-lesson.js';
import {brainClient} from './brain-client.js';
import {showTutorPreferences,tutorUpdate} from './tutor-preferences.js';
import {mountStorageReview} from './brain-storage.js';
import {mountScope,scopedItems,scopeAnswer,modes} from './tutor-scope.js';
import {showCitation} from './brain-view.js';
import {brainContextPayload} from './brain-context-payload.js';
import {createCourseTools,courseDirectory} from './tutor-course-tools.js';
import {readLearningMemory} from './tutor-learning.js';
import {configureAttachmentViewer} from './attachment-viewer.js';
import {createConversationNavigator} from './conversation-navigator.js';
import {imagePreview,isPreviewImage,documentPreview,isPreviewDocument} from './tutor-image-preview.js';
import {confirmDialog} from './confirm-dialog.js';
import {customSelect} from './custom-select.js';
import {renderChart} from './tutor-charts.js';
import {showRenameChatDialog} from './rename-chat-dialog.js';
import {markdown} from './tutor-markdown.js';
import {MODEL_EFFORTS,EFFORT_LABELS,MODEL_LABELS} from './tutor-models.js';
import {readModelDefault,preferenceKey} from './model-preferences.js';
import {mountModelPreferences} from './model-preference-controls.js';
import {createAttachments} from './tutor-attachments.js';
import {indexBrain,automaticEvidence,brainMessages,validateAnswer} from './tutor-brain.js';
import {listChats,createChat,appendMessage,replaceLastUserMessage,deleteChat,renameChat,setChatBookmark,applyGeneratedChatTitle} from './chat-store.js';
import {syncDesktopBrain,courseBrainItems} from './desktop-brain.js';
const $=id=>document.getElementById(id),node=(tag,text)=>{const n=document.createElement(tag);n.textContent=text;return n;};
const ENDPOINT='http://127.0.0.1:11435/api/chat';
const conversationNavigator=createConversationNavigator($('tutor-answer'));
const generatedPreviewFiles=new WeakMap();
let key=null,controller=null,generation=0;
let attachmentController=null,activeWork=null,editingMessage=null,editSubmission=null;
let activeTurn=null;
let accountSignedIn=false,signInTabId=null;
let runtimeState='unknown',lifecycleBusy=false,bridgeKey='',lifecyclePromise=null;
let runtimeMessage='';
let folderReady=false;
let chat=null,chats=[],chatLoading=false;
const drafts=new Map();
const sources=mountScope(courseBrainItems,()=>key);
window.addEventListener('tutor-lecture',({detail})=>{
 if(detail.courseKey!==key||controller||chatLoading||$('tutor-question').value.trim())return;
 if($('tutor-scope').value==='selected')sources.use([detail.versionId]);
 $('tutor-question').value='Teach me from '+JSON.stringify(detail.title)+'. Start with the first concept.';
 $('tutor-brain').open=false;controls();rememberChat();$('tutor-question').focus();
});
window.addEventListener('tutor-topic-quiz',({detail})=>{
 if(detail.courseKey!==key||controller||chatLoading||$('tutor-question').value.trim())return;
 if(!detail.tracked)sources.use(detail.versions);
 const level=detail.confidence==='Confident'?'a challenging application':detail.confidence==='Review'?'a fresh foundational question without giving away the answer':'a short exam-style question';
 $('tutor-question').value='Ask me '+level+' about '+JSON.stringify(detail.topic)+'. Cite a saved page. Wait for my answer, then give feedback and adapt the next question.';
 $('tutor-brain').open=false;controls();rememberChat();$('tutor-question').focus();
});
window.uniHubChatMatch=(id,q)=>chats.find(c=>c.id===id)?.messages.some(m=>[m.text,m.question,...(m.paragraphs||[]).map(p=>p.text)].some(t=>t?.toLowerCase().includes(q)));
const modelPicker=$('tutor-model'),effortPicker=$('tutor-effort'),modelPanel=$('tutor-model-panel');
for(const [id,label] of Object.entries(MODEL_LABELS))modelPicker.add(new Option(label,id));
const modelDropdown=customSelect(modelPicker,'Model');
modelDropdown.menu.classList.add('tutor-model-menu');
const conversationDropdown=customSelect($('tutor-conversations'),'Conversation');
conversationDropdown.menu.classList.add('tutor-conversation-menu');
window.addEventListener('resize',()=>{if(innerWidth>900&&conversationDropdown.menu.matches(':popover-open'))conversationDropdown.menu.hidePopover();});
let chatModelOverride=false;
const initialModel=readModelDefault('tutor');
modelPicker.value=initialModel.model;
let efforts=MODEL_EFFORTS[initialModel.model];
effortPicker.max=efforts.length-1;effortPicker.value=efforts.indexOf(initialModel.effort);
function positionModelPanel(){
 const box=$('tutor-model-trigger').getBoundingClientRect(),panelBox=modelPanel.getBoundingClientRect(),width=panelBox.width;
 modelPanel.style.left=`${Math.max(12,Math.min(box.left+box.width/2-width/2,innerWidth-width-12))}px`;
 modelPanel.style.top=`${Math.max(12,box.top-panelBox.height-8)}px`;
}
function modelSettings(){return {model:modelPicker.value,reasoningEffort:efforts[Number(effortPicker.value)]};}
function showModelSettings(){
 effortPicker.max=efforts.length-1;
 const index=Number(effortPicker.value),label=EFFORT_LABELS[efforts[index]];
 const dots=$('tutor-effort-dots');dots.replaceChildren();
 for(let i=0;i<efforts.length;i++){const dot=node('span','');dot.style.left=`${i/(efforts.length-1)*100}%`;dots.append(dot);}
 effortPicker.closest('.effort-slider').style.setProperty('--effort-fill',`${index/(efforts.length-1)*100}%`);
 $('tutor-model-label').textContent=modelPicker.selectedOptions[0].textContent;
 $('tutor-panel-model-label').textContent=modelPicker.selectedOptions[0].textContent;
 modelDropdown.sync();
 $('tutor-effort-label').textContent=label;$('tutor-effort-title').textContent=label;effortPicker.setAttribute('aria-valuetext',label);
 if(modelPanel.matches(':popover-open'))positionModelPanel();
 if(runtimeState==='running')renderConnectionStatus();
}
modelPicker.onchange=()=>{
 chatModelOverride=true;
 const previous=efforts[Number(effortPicker.value)];efforts=MODEL_EFFORTS[modelPicker.value];
 effortPicker.max=efforts.length-1;effortPicker.value=efforts.includes(previous)?efforts.indexOf(previous):efforts.indexOf('low');
 showModelSettings();
};effortPicker.oninput=()=>{chatModelOverride=true;showModelSettings();};
function applyTutorDefault(){
 if(chatModelOverride)return;
 const saved=readModelDefault('tutor');modelPicker.value=saved.model;efforts=MODEL_EFFORTS[saved.model];effortPicker.max=efforts.length-1;effortPicker.value=efforts.indexOf(saved.effort);showModelSettings();
}
window.addEventListener('unihub-model-default-change',event=>{if(event.detail.purpose==='tutor')applyTutorDefault();});
window.addEventListener('storage',event=>{if(event.key===null||event.key===preferenceKey('tutor'))applyTutorDefault();});
modelPanel.addEventListener('beforetoggle',event=>{
 if(event.newState==='open'){
  const trigger=$('tutor-model-trigger'),box=trigger.getBoundingClientRect();
  trigger.style.width=`${box.width}px`;trigger.style.height=`${box.height}px`;
 }
});
modelPanel.addEventListener('toggle',()=>{
 const open=modelPanel.matches(':popover-open');
 $('tutor-model-label').hidden=open;$('tutor-effort-label').hidden=open;
 $('tutor-select-effort-label').hidden=!open;
 if(!open&&modelDropdown.menu.matches(':popover-open'))modelDropdown.menu.hidePopover();
 if(!open){const trigger=$('tutor-model-trigger');trigger.style.removeProperty('width');trigger.style.removeProperty('height');}
 if(open)positionModelPanel();
});
modelPanel.addEventListener('keydown',event=>{if(event.key==='Escape'){event.stopPropagation();event.preventDefault();modelPanel.hidePopover();$('tutor-model-trigger').focus();}});
window.addEventListener('resize',()=>{if(modelPanel.matches(':popover-open'))positionModelPanel();});
showModelSettings();
const selectionKey=courseKey=>`uniHubTutorActiveChat:${courseKey}`;
const freshChat=courseKey=>({id:`draft:${courseKey}`,courseKey,messages:[],draft:true});
function rememberChat(){if(!chat)return;drafts.set(chat.id,$('tutor-question').value);try{localStorage.setItem(selectionKey(chat.courseKey),chat.draft?'':chat.id);}catch{}}
function restoreDraft(){$('tutor-question').value=drafts.get(chat?.id)||'';}
function controls(){
 for(const button of document.querySelectorAll('.tutor-answer-choice'))button.disabled=button.dataset.current!=='true'||Boolean(controller)||lifecycleBusy||chatLoading;
 for(const input of document.querySelectorAll('.question-custom-answer'))input.disabled=input.dataset.current!=='true'||Boolean(controller)||lifecycleBusy||chatLoading;
 for(const button of document.querySelectorAll('.question-card-send'))button.disabled=button.dataset.current!=='true'||button.dataset.ready!=='true'||Boolean(controller)||lifecycleBusy||chatLoading;
 for(const button of document.querySelectorAll('.question-card-skip'))button.disabled=button.dataset.current!=='true'||Boolean(controller)||lifecycleBusy||chatLoading;
 for(const button of document.querySelectorAll('.message-edit-button'))button.disabled=Boolean(controller)||lifecycleBusy||chatLoading;
 for(const id of ['tutor-scope','tutor-pick','tutor-model-trigger','tutor-model','tutor-effort'])$(id).disabled=Boolean(controller)||Boolean(attachmentController)||chatLoading;
 const stopping=Boolean(attachmentController)||(Boolean(controller)&&!$('tutor-question').value.trim()),send=$('tutor-ask');
 send.type=stopping?'button':'submit';
 send.disabled=stopping?Boolean((controller||attachmentController).signal.aborted):Boolean(activeTurn?.sending)||(!controller&&lifecycleBusy)||chatLoading||!chat||Boolean(editingMessage)||(!$('tutor-question').value.trim()&&!attachments.items().length);
 const label=stopping?(attachmentController?'Stop import':'Stop answer'):'Send question';
 send.setAttribute('aria-label',label);send.title=label;
 send.innerHTML=stopping?'<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="currentColor"><rect x="6" y="6" width="12" height="12" rx="2"/></svg>':'<svg aria-hidden="true" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5m-6 6 6-6 6 6"/></svg>';
 $('tutor-add-source').disabled=!key||chatLoading||Boolean(controller)||Boolean(attachmentController);
 $('tutor-conversations').disabled=chatLoading||Boolean(controller)||!chats.length;
 $('tutor-new-chat').disabled=chatLoading||Boolean(controller)||!key;
 $('tutor-question').disabled=chatLoading||!chat;
 $('tutor-disconnect').disabled=lifecycleBusy;
 $('tutor-disconnect').textContent=runtimeState==='connecting'?'Continue sign in':accountSignedIn?'Sign out':'Sign in';
 attachments.render();
}
function renderConnectionStatus(){
 $('tutor-runtime-status').textContent=runtimeState==='running'?'Connected to ChatGPT.':runtimeMessage;
 $('tutor-runtime-status').hidden=false;
}
function closeSignInTab(){if(signInTabId!==null){const id=signInTabId;signInTabId=null;chrome.tabs.remove(id).catch(()=>{});}}
function showRuntime(result){
 if(result.state==='running'&&result.signedIn!==false)closeSignInTab();
 if(typeof result.signedIn==='boolean')accountSignedIn=result.signedIn;else if(result.state==='running')accountSignedIn=true;
 runtimeState=result.state;bridgeKey=result.bridgeKey||'';

 folderReady=result.brainFolders===true;
 runtimeMessage=({running:'Connected to ChatGPT.',stopped:accountSignedIn?'Your ChatGPT sign-in is saved.':'Not signed in. Connect your ChatGPT account to use the tutor.',connecting:'Finish signing in in the ChatGPT tab, then send your question again.'}[result.state])||result.message||'Tutor status is unavailable.';
 if(result.signOutWarning)runtimeMessage=result.signOutWarning;
 renderConnectionStatus();
 controls();
}
function lifecycle(action){
 if(lifecyclePromise)return lifecyclePromise;
 lifecycleBusy=true;controls();
 if(action==='disconnect'){controller?.abort();attachmentController?.abort();}
 $('tutor-runtime-status').textContent=action==='start'?'Connecting to ChatGPT…':action==='disconnect'?'Signing out of ChatGPT…':'Checking saved sign-in…';
 lifecyclePromise=(async()=>{
  try{
   let result=await chrome.runtime.sendMessage({type:'tutor-lifecycle',action,theme:document.documentElement.dataset.theme});
   if(['start','status'].includes(action)&&result.bridgeKey&&result.protocolVersion!==30){
    result={state:'error',message:'The running ChatGPT helper is outdated. Reload the Uni Hub extension in Brave to restart it; refreshing this dashboard alone does not restart the helper. Your saved sign-in is kept.'};
   }
   showRuntime(result);
   if(result.url){const url=new URL(result.url);if(url.origin==='https://auth.openai.com'){closeSignInTab();const tab=await chrome.tabs.create({url:result.url});signInTabId=tab.id;if(runtimeState==='running')closeSignInTab();}}
   return result;
  }catch{
   const result={state:'error',message:'The local helper is unavailable. Reload the extension and try again.'};showRuntime(result);return result;
  }finally{lifecycleBusy=false;lifecyclePromise=null;controls();}
 })();
 return lifecyclePromise;
}
$('open-brain-folder').onclick=async()=>{
 const button=$('open-brain-folder');button.disabled=true;
 try{
  if(!bridgeKey)await lifecycle('status');
  if(!bridgeKey)throw Error('Reload Uni Hub to connect the local folder helper.');
  const response=await fetch('http://127.0.0.1:11435/api/open-brain-folder',{method:'POST',headers:{'Content-Type':'application/json','X-UniHub-Key':bridgeKey},body:'{}'});
  const result=await response.json();if(!response.ok)throw Error(result.error||'Could not open the local brain folder.');
  $('status').textContent='';
 }catch(error){$('status').textContent=error.message;$('status').dataset.error='true';}
 finally{button.disabled=false;}
};
$('tutor-settings').prepend($('panel-settings-icon').content.cloneNode(true));
$('tutor-settings').onclick=()=>$('tutor-settings-dialog').showModal();
$('tutor-settings-close').onclick=()=>$('tutor-settings-dialog').close();
mountModelPreferences($('tutor-settings-dialog'));
mountStorageReview($('tutor-settings-dialog'));
if(new URLSearchParams(location.search).get('settings')==='1'){$('tutor-settings-dialog').showModal();history.replaceState(null,'',location.pathname+location.hash);}

$('tutor-disconnect').onclick=async()=>{if(lifecycleBusy)return;await lifecycle(accountSignedIn?'disconnect':'start');};
chrome.runtime.onMessage.addListener(message=>{if(message?.type==='tutor-lifecycle-state')showRuntime(message);});
const attachments=createAttachments({
 scope:()=>chat?.id||'',isBusy:()=>Boolean(controller)||chatLoading,
 onChange:()=>controls(),onError:text=>{$('tutor-status').textContent=text;},
 localImage:async(file,signal)=>{
  if(lifecyclePromise)await lifecyclePromise;
  if(!bridgeKey)await lifecycle('status');
  const data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(Error('Could not read image.'));reader.readAsDataURL(file);});
  const response=await fetch('http://127.0.0.1:11435/api/image',{method:'POST',headers:{'Content-Type':'application/json','X-UniHub-Key':bridgeKey},signal,body:JSON.stringify({data})});
  if(!response.ok){const result=await response.json();throw Error(result.error||'HEIC conversion failed. Reload Uni Hub or export the image as PNG.');}
  return response.blob();
 }
});
configureAttachmentViewer(async({action,name,file,appPath,makeDefault})=>{
 if(lifecyclePromise)await lifecyclePromise;
 if(!bridgeKey)await lifecycle('status');
 let data;
 if(file)data=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result.split(',')[1]);reader.onerror=()=>reject(Error('Could not read the attachment.'));reader.readAsDataURL(file);});
 const response=await fetch('http://127.0.0.1:11435/api/file-viewer',{method:'POST',headers:{'Content-Type':'application/json','X-UniHub-Key':bridgeKey},body:JSON.stringify({action,name,data,appPath,makeDefault})});
 const result=await response.json();if(!response.ok)throw Error(response.status===403?'The running Uni Hub helper is outdated. Reload the Uni Hub extension to load the attachment viewer.':result.error||'The default application could not be opened.');return result;
});
function reportFrontendError(value){
 if(!bridgeKey)return;
 const message=String(value?.stack||value?.message||value||'Unknown UI error').slice(0,5000);
 fetch('http://127.0.0.1:11435/api/diagnostic-event',{method:'POST',headers:{'Content-Type':'application/json','X-UniHub-Key':bridgeKey},body:JSON.stringify({message})}).catch(()=>{});
}
window.addEventListener('error',event=>reportFrontendError(event.error||event.message));
window.addEventListener('unhandledrejection',event=>reportFrontendError(event.reason));
lifecycle('status');
function workDuration(work){
 const seconds=Math.max(0,Math.floor(((work.finishedAt||Date.now())-work.startedAt)/1000));
 return seconds>=60?`${Math.floor(seconds/60)}m ${seconds%60}s`:`${seconds}s`;
}
function workLabel(work,live){
 return `${live?'Working':'Worked'} for ${workDuration(work)}`;
}
function workPanel(work,live=false,summaries=work.reasoningSummary||[],steering=[]){
 const available=(work.progressEntries?.length?work.progressEntries:[...summaries,...(work.updates||[])]).filter(text=>typeof text==='string'&&text.trim());
 if(live)steering=(chat?.messages||[]).filter(message=>message.steering&&message.turnId===work.turnId);
 const timeline=work.progressTimeline?.length?work.progressTimeline.map(entry=>({...entry,kind:entry.kind||'progress'})):available.map((text,index)=>({text,at:work.startedAt+index,kind:'progress'}));
 timeline.push(...steering.map(message=>({text:message.text,at:new Date(message.createdAt).getTime(),kind:'user'})));
 timeline.sort((a,b)=>a.at-b.at);
 const expandable=!live&&timeline.length>0;
 const panel=node(expandable?'details':'div','');panel.className='tutor-work';
 if(live)panel.dataset.liveWork='true';
 const label=node(expandable?'summary':'span',workLabel(work,live));label.className='tutor-work-label';panel.append(label);
 if(timeline.length){
  const content=node('div','');content.className='tutor-work-steps';
  for(const entry of timeline){
   if(entry.kind==='user'){const item=node('p',entry.text);item.className='tutor-steering-history';item.setAttribute('aria-label','Your mid-answer instruction');content.append(item);}
   else if(entry.kind==='tool'){
    const row=node('div','');row.className='tutor-action-row';
    const icon=document.createElementNS('http://www.w3.org/2000/svg','svg');for(const [key,value] of Object.entries({width:20,height:20,viewBox:'0 0 24 24',fill:'none',stroke:'currentColor','stroke-width':1.5,'stroke-linecap':'round','stroke-linejoin':'round','aria-hidden':'true'}))icon.setAttribute(key,value);
    const path=document.createElementNS(icon.namespaceURI,'path');path.setAttribute('d',entry.operation==='read'?'M3 4c4-1 6 0 9 2 3-2 5-3 9-2v15c-4-1-6 0-9 2-3-2-5-3-9-2V4Zm9 2v15':entry.operation==='browser'?'M3 4h18v16H3V4Zm0 4h18':entry.operation==='command'?'M4 4h16v16H4V4Zm3 4 4 4-4 4m6 0h4':entry.operation==='search'?'M10 17a7 7 0 1 0 0-14 7 7 0 0 0 0 14Zm5-2 6 6':['edit','create'].includes(entry.operation)?'m14 4 6 6M4 20l5-1L21 7l-5-5L4 14v6Z':'M3 7h7l2 2h9v11H3V7Zm0 0V4h7l2 3');icon.append(path);row.append(icon,node('span',entry.text));
    if(entry.operation==='command'){
     const details=node('details','');details.className='tutor-terminal-output';details.dataset.actionId=entry.id||'';const summary=node('summary','');summary.append(row);details.append(summary);
     if(typeof entry.output==='string'&&entry.output)details.append(node('pre',entry.output));
     if(entry.exitCode!==undefined)details.append(node('small',entry.cancelled?'Cancelled':entry.timedOut?'Time limit reached':`Exit code: ${entry.exitCode??'terminated'}`));content.append(details);
    }else content.append(row);
   }else content.append(markdown(entry.text));
  }
  panel.append(content);
 }
 if(live){const thinking=node('div','Thinking');thinking.className='tutor-thinking';panel.append(thinking);}
 return panel;
}
function replaceWorkPanel(panel,replacement){
 const expanded=new Set([...panel.querySelectorAll('.tutor-terminal-output[open]')].map(node=>node.dataset.actionId));for(const details of replacement.querySelectorAll('.tutor-terminal-output'))details.open=expanded.has(details.dataset.actionId);
 const thinking=panel.querySelector('.tutor-thinking');if(thinking)replacement.querySelector('.tutor-thinking')?.replaceWith(thinking);
 const log=$('tutor-answer'),atBottom=log.scrollHeight-log.scrollTop-log.clientHeight<64;
 panel.replaceWith(replacement);if(atBottom)log.scrollTop=log.scrollHeight;
}
function updateLiveWork(){
 if(!activeWork||activeWork.courseKey!==key||!controller)return;
 const panel=$('tutor-answer').querySelector('[data-live-work]');if(!panel)return;
 panel.querySelector('.tutor-work-label').textContent=workLabel(activeWork,true);
}
function responseCopyControl(message,text){
 const wrapper=node('div','');wrapper.className='response-copy-control';
 const button=node('button','');button.type='button';button.className='response-copy';
 const copyLabel=message.role==='user'?'Copy message':'Copy response';
 button.setAttribute('aria-label',copyLabel);
 const copyIcon='<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="8" width="13" height="13" rx="3"/><path d="M8 8V6a3 3 0 0 1 3-3h7a3 3 0 0 1 3 3v7a3 3 0 0 1-3 3h-2"/></svg>';
 button.innerHTML=copyIcon;
 const tooltip=node('span',copyLabel);tooltip.className='response-copy-tooltip';
 tooltip.id=`copy-response-${message.id}`;tooltip.setAttribute('role','tooltip');
 button.setAttribute('aria-describedby',tooltip.id);
 const status=node('span','');status.className='sr-only';status.setAttribute('role','status');
 button.onclick=async()=>{
  try{
   await navigator.clipboard.writeText(text);
   button.innerHTML='<svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="m5 12 4 4L19 6"/></svg>';
   tooltip.textContent='Copied';status.textContent='Response copied.';
   setTimeout(()=>{if(button.isConnected){button.innerHTML=copyIcon;tooltip.textContent=copyLabel;status.textContent='';}},1500);
  }catch{tooltip.textContent='Could not copy';status.textContent='Could not copy. Select the response text to copy it manually.';}
 };
 wrapper.append(button,tooltip,status);return wrapper;
}
function answerChoices(message){
 if(message.role!=='assistant')return [];
 if(message.choices?.length)return message.choices;
 // Older stored quizzes used plain A./B./C. lines; make those usable too.
 const text=[message.text,message.question,...(message.paragraphs||[]).map(paragraph=>paragraph.text)].filter(Boolean).join('\n');
 const choices=[...text.matchAll(/^\s*([A-F])[.)]\s+([^\n]+)$/gm)].map(match=>({id:match[1],label:match[2].trim()}));
 return choices.length>=2&&choices.length<=6&&new Set(choices.map(choice=>choice.id)).size===choices.length?choices:[];
}
function renderChat(){
 const picker=$('tutor-conversations');picker.replaceChildren();
 for(const item of chats){const option=node('option',`${item.title} · ${new Date(item.updatedAt).toLocaleDateString()}`);option.value=item.id;picker.append(option);}
 if(chat)picker.value=chat.id;
 conversationDropdown.sync();
 const log=$('tutor-answer'),top=log.scrollTop,follow=log.dataset.chat!==chat?.id||log.scrollHeight-top-log.clientHeight<80;
 log.dataset.chat=chat?.id||'';log.replaceChildren();
 if(!chat?.messages.length){const empty=node('div','');empty.className='empty-chat';empty.append(node('h3','What are we learning today?'),node('p','Choose your sources or ask a question.'));for(const text of ['Explain a core concept from '+($('tutor-title').textContent.replace(/ Tutor$/,'')||'this course')+' with a worked example','What should I revise for the exam? Cite the original pages.','Quiz me on my weakest topic, one question at a time']){const suggestion=node('button',text);suggestion.type='button';suggestion.className='suggestion';suggestion.onclick=()=>{$('tutor-question').value=text;controls();$('tutor-question').focus();};empty.append(suggestion);}log.append(empty);}
 const latestReply=[...(chat?.messages||[])].reverse().find(message=>message.role!=='user');
 const latestUser=[...(chat?.messages||[])].reverse().find(message=>message.role==='user'&&!message.steering);
 const completedPanel=reply=>workPanel(reply.work,false,reply.reasoningSummary||[],chat.messages.filter(item=>item.steering&&item.turnId===reply.work.turnId));
 const shownWork=new Set();
 for(const message of chat?.messages||[]){
  const choices=answerChoices(message);
  const visibleText=text=>message.question&&text.trim()===message.question.trim()?'':choices.length&&!message.choices?.length?text.replace(/^\s*[A-F][.)]\s+[^\n]+$/gm,'').trim():text;

  const article=node('article','');article.className='chat-message';article.dataset.role=message.role;
  article.dataset.messageId=message.id;
  if(message.kind==='paused'||message.text==='Answer cancelled. Your saved conversation is kept.')article.dataset.kind='paused';
  article.setAttribute('aria-label',message.role==='user'?'You':message.role==='assistant'?'ChatGPT':'Conversation update');
  if(message.steering&&message.turnId&&!shownWork.has(message.turnId)){
   const reply=chat.messages.find(item=>item.work?.turnId===message.turnId);
   if(reply){log.append(completedPanel(reply));shownWork.add(message.turnId);}
   else if(activeWork?.turnId===message.turnId&&controller){log.append(workPanel(activeWork,true));shownWork.add(message.turnId);}
  }
  if(message.steering&&message.turnId&&(chat.messages.some(item=>item.work?.turnId===message.turnId)||(controller&&activeWork?.turnId===message.turnId)))continue;
  if(message.work&&(!message.work.turnId||!shownWork.has(message.work.turnId))){log.append(completedPanel(message));if(message.work.turnId)shownWork.add(message.work.turnId);}
  if(message.steeringWarnings?.length)for(const warning of message.steeringWarnings)article.append(node('small',warning));
  if(message.wholeDocument)article.append(node('small',`Whole document · ${message.wholeDocument.count} ${message.wholeDocument.format==='pdf'?'pages':'slides'} sent`));
  if(message.visualInterpretation)article.append(node('small','Visual interpretation · check diagrams and equations against the cited original.'));
  if(message.libraryWarning)article.append(node('small',message.libraryWarning));
  if(message.attachments?.length){
   const chips=node('div','');chips.className='sent-attachments';
   for(const [index,file] of message.attachments.entries()){
    const original=message.attachmentFiles?.[index];
    if(!file.preview&&!isPreviewImage(original)&&isPreviewDocument(original)){chips.append(documentPreview(original));}
    else if(file.preview||isPreviewImage(original)){const image=imagePreview(original||file.preview,file.name);chips.append(image);}
    else{const chip=node('span',file.name);chip.className='sent-attachment-chip';chip.title=file.name;chips.append(chip);}
   }
   if(message.role==='user')log.append(chips);else article.append(chips);
  }
  if(editingMessage?.id===message.id){
   article.classList.add('message-editing');
   const input=node('textarea','');input.className='message-edit-input';input.rows=1;input.value=editingMessage.text;input.maxLength=1500;input.setAttribute('aria-label','Edit your message');
   const resize=()=>{input.style.height='auto';input.style.height=`${Math.max(24,input.scrollHeight)}px`;};
   input.oninput=()=>{editingMessage.text=input.value;send.disabled=!input.value.trim();resize();};
   const actions=node('div','');actions.className='message-edit-actions';
   const cancel=node('button','Cancel');cancel.type='button';cancel.onclick=()=>{editingMessage=null;renderChat();$('tutor-question').focus();};
   const send=node('button','Send');send.type='button';send.className='message-edit-send';send.disabled=!input.value.trim();
   send.onclick=()=>{
    if(controller||lifecycleBusy||chatLoading)return;
    editSubmission={id:message.id,text:input.value.trim(),files:message.attachmentFiles||[],composerDraft:$('tutor-question').value};
    editingMessage=null;$('tutor-form').requestSubmit();
   };
   input.onkeydown=event=>{if(event.key==='Escape'){event.preventDefault();cancel.click();}else if(event.key==='Enter'&&(event.ctrlKey||event.metaKey)){event.preventDefault();send.click();}};
   actions.append(cancel,send);article.append(input,actions);log.append(article);
   requestAnimationFrame(()=>{if(input.isConnected){resize();input.focus();input.setSelectionRange(input.value.length,input.value.length);}});
   continue;
  }
  if(message.text&&visibleText(message.text))article.append(message.role==='assistant'?markdown(visibleText(message.text)):node('p',article.dataset.kind==='paused'?'Paused.':visibleText(message.text)));
  for(const paragraph of message.paragraphs||[]){
   if(visibleText(paragraph.text))article.append(markdown(visibleText(paragraph.text)));
   for(const id of [...new Set(paragraph.sources)]){
    const source=message.evidence?.find(e=>e.id===id);if(!source)continue;
    const attachedImage=source.image&&source.sourceKey?.startsWith('attachment:');
    const button=node('button',attachedImage?'':'['+(message.evidence.indexOf(source)+1)+'] '+(source.page?'p. '+source.page:source.label));button.type='button';
    button.title=source.title+' · '+source.label;button.setAttribute('aria-label',button.title);button.className='brain-cite';
    if(attachedImage){button.className='tutor-image-citation';button.setAttribute('aria-label',`View attached image: ${source.title}`);const original=chat.messages.flatMap(item=>item.attachmentFiles||[]).find(file=>file.name===source.title);button.append(imagePreview(original||source.image,source.title));}
    button.onclick=()=>{
     if(attachedImage)return;
     showCitation(key,source);
    };article.append(button);
   }
  }
  if(choices.length){
   const options=node('section','');options.className='tutor-question-card';
   const current=message===latestReply;
   const heading=node('div','');heading.className='question-card-heading';
   const title=node('span','Question');
   const close=node('button','×');close.type='button';close.className='question-card-close';close.setAttribute('aria-label','Dismiss question');close.onclick=()=>{options.hidden=true;};heading.append(title,close);
   const prompt=markdown(message.question||'Choose your answer');prompt.classList.add('question-card-prompt');
   const list=node('div','');list.className='tutor-answer-choices';list.setAttribute('role','group');list.setAttribute('aria-label','Answer choices');
   const custom=node('textarea','');custom.className='question-custom-answer';custom.dataset.current=String(current);custom.rows=1;custom.maxLength=1500;custom.placeholder='Or write your own response';custom.setAttribute('aria-label','Your own response');
   const footer=node('div','');footer.className='question-card-footer';
   const skip=node('button','Skip');skip.type='button';skip.className='question-card-skip';skip.dataset.current=String(current);
   const send=node('button','Send');send.type='button';send.className='question-card-send';send.dataset.current=String(current);send.dataset.ready='false';send.disabled=true;
   let selected='';
   const submit=text=>{
    if(controller||lifecycleBusy||!current)return;
    editSubmission={text,files:[],composerDraft:$('tutor-question').value};$('tutor-form').requestSubmit();
   };
   for(const [index,choice] of choices.entries()){
    const button=node('button','');button.type='button';button.className='tutor-answer-choice';button.dataset.current=String(current);button.setAttribute('aria-pressed','false');
    const number=node('span',String(index+1));number.className='question-choice-number';button.append(number,node('span',choice.label));
    button.onclick=()=>{
     selected=`${choice.id}. ${choice.label}`;custom.value='';
     for(const other of list.children)other.setAttribute('aria-pressed',String(other===button));
     send.dataset.ready='true';controls();
    };list.append(button);
   }
   custom.oninput=()=>{
    selected='';for(const button of list.children)button.setAttribute('aria-pressed','false');
    send.dataset.ready=String(Boolean(custom.value.trim()));controls();
   };
   send.onclick=()=>submit(custom.value.trim()||selected);
   skip.onclick=()=>submit('Skip this question and continue using reasonable assumptions.');
   footer.append(custom,skip,send);options.append(heading,prompt,list,footer);article.append(options);
  }
  for(const chart of message.charts||[]){
   try{article.append(renderChart(chart));}catch{article.append(node('p','This saved chart could not be displayed. Ask the tutor to regenerate it.'));}
  }
  for(const error of message.chartErrors||[])article.append(node('p',error));
  if(message.sourceChanges?.length){
   const changes=node('details','');changes.className='tutor-source-changes';changes.append(node('summary',`${message.sourceChanges.length} source ${message.sourceChanges.length===1?'change':'changes'} saved`));
   for(const change of message.sourceChanges){changes.append(node('p',`${change.action==='created'?'Created':change.action==='deleted'?'Deleted':'Edited'} ${change.path}`));if(typeof change.oldText==='string'||typeof change.newText==='string'){const code=node('pre',`Before:\n${change.oldText||'(new file)'}\n\nAfter:\n${change.newText||''}`);changes.append(code);}}
   if(message.sourceBackupId)changes.append(node('small',`Originals saved in .unihub-source-history/${message.sourceBackupId}`));article.append(changes);
  }
  if(message.generatedFiles?.length){
   const downloads=node('div','');downloads.className='tutor-generated-files';
   for(const file of message.generatedFiles){
    if(!(file.blob instanceof Blob))continue;
    let previewFile=generatedPreviewFiles.get(file.blob);
    if(!previewFile){previewFile=new File([file.blob],file.name,{type:file.blob.type});generatedPreviewFiles.set(file.blob,previewFile);}
    downloads.append(documentPreview(previewFile));
   }article.append(downloads);
  }
  for(const error of message.fileErrors||[])article.append(node('p',`File unavailable — ${error}`));
  {
   article.dataset.latestReply=String(message===latestReply);
   const text=article.dataset.kind==='paused'?'Paused.':[message.text,message.question,...(message.paragraphs||[]).map(paragraph=>paragraph.text),...(message.choices||[]).map(choice=>`${choice.id}. ${choice.label}`)].filter(Boolean).join('\n\n');
   if(text){
    const toolbar=node('div','');toolbar.className='message-toolbar';
    toolbar.append(responseCopyControl(message,text));
    if(message.role==='assistant'&&!message.developmentMode){
     const branch=node('button','Branch');branch.type='button';branch.className='message-edit-button';
     const origin=chat,end=origin.messages.indexOf(message)+1;
     const fork=async regenerate=>{
      if(controller||chatLoading||chat!==origin)return;
      const user=origin.messages[end-2];
      if(regenerate&&user?.role!=='user')return;
      if(regenerate&&user.scopeKey){
       try{if(sources.get().key!==user.scopeKey)throw Error('Choose the original source mode before regenerating.');}
       catch(e){$('tutor-status').textContent=e.message;return;}
      }
      rememberChat();chatLoading=true;controls();
      try{
       const forked=await createChat(key,{chat:origin,end:regenerate?end-2:end});
       if(chat!==origin)return;
       chat=forked;chats=[forked,...chats];restoreDraft();rememberChat();chatLoading=false;renderChat();
       if(regenerate){editSubmission={text:user.text,files:user.attachmentFiles||[],composerDraft:'',regenerate:true};$('tutor-form').requestSubmit();}
      }catch(e){if(chat===origin){chatLoading=false;controls();$('tutor-status').textContent=e.message;}}
     };
     branch.onclick=()=>fork(false);toolbar.append(branch);
     if(message===latestReply&&origin.messages[end-2]?.role==='user'&&!origin.messages[end-2].steering){
      const redo=node('button','Regenerate');redo.type='button';redo.className='message-edit-button';redo.title='Try again in a new branch';redo.onclick=()=>fork(true);toolbar.append(redo);
     }
     if(message.sourceMode)toolbar.append(node('small',modes[message.sourceMode]));
    }
    const date=new Date(message.createdAt);
    if(Number.isFinite(date.getTime())){
     const time=node('time',date.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit',hour12:false}));
     time.className='message-time';time.dateTime=date.toISOString();
     time.title=date.toLocaleString();time.setAttribute('aria-label',`${message.role==='user'?'Sent':'Received'} ${date.toLocaleString()}`);
     toolbar.append(time);
    }
    if(message===latestUser){
     const edit=node('button','');edit.type='button';edit.className='response-copy message-edit-button';edit.setAttribute('aria-label','Edit message');edit.title='Edit message';edit.disabled=Boolean(controller)||lifecycleBusy;
     edit.innerHTML='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="m16 3 5 5-12 12-6 1 1-6Z"/><path d="m14 5 5 5"/></svg>';
     edit.onclick=()=>{editingMessage={id:message.id,text:message.text||''};renderChat();};toolbar.append(edit);
    }
    article.append(toolbar);
   }
  }
  log.append(article);
 }
 if(activeWork?.courseKey===key&&controller&&!shownWork.has(activeWork.turnId))log.append(workPanel(activeWork,true));

 log.scrollTop=follow?log.scrollHeight:top;controls();
 const navigatorChat=chat,navigatorCourse=key;
 conversationNavigator.render({chatId:chat?.id,messages:chat?.messages||[],bookmarks:chat?.bookmarks||[],onBookmark:async(messageId,saved)=>{
  const updated=await setChatBookmark(navigatorCourse,navigatorChat.id,messageId,saved);
  if(chat?.id===updated.id)chat.bookmarks=updated.bookmarks;
  chats=chats.map(item=>item.id===updated.id?{...item,bookmarks:updated.bookmarks}:item);
  return updated.bookmarks.includes(messageId);
 }});
}
async function openChats(courseKey,token,newConversation=false){
 chatLoading=true;chat=null;chats=[];renderChat();
 try{
  let available=(await listChats(courseKey)).filter(c=>c.messages.length);
  if(token!==generation||courseKey!==key)return;
  let selectedId;try{selectedId=localStorage.getItem(selectionKey(courseKey));}catch{}
  const selected=newConversation||selectedId===''?freshChat(courseKey):(available.find(c=>c.id===selectedId)||available[0]||freshChat(courseKey));
  if(token!==generation||courseKey!==key)return;
  chats=available;chat=selected;restoreDraft();rememberChat();renderChat();

  $('tutor-status').textContent='';
 }catch{if(token===generation)$('tutor-status').textContent='Your chats could not be opened. Reopen the course to try again. Existing saved materials were not changed.';}
 finally{if(token===generation){chatLoading=false;controls();}}
}
export function setTutorCourse(next){
 if(next===key)return;sources.reset();$('chat-search').value='';editingMessage=null;editSubmission=null;rememberChat();key=next;const token=++generation;controller?.abort();controller=null;attachmentController?.abort();attachmentController=null;
 $('tutor-question').value='';
 if(!next){chat=null;chats=[];chatLoading=false;renderChat();return;}
 const initialChats=openChats(next,token);window.uniHubStartup?.track('tutor',initialChats);
}
$('tutor-new-chat').onclick=()=>{if(!key||controller||chatLoading)return;editingMessage=null;rememberChat();$('tutor-question').value='';openChats(key,++generation,true);};
$('tutor-conversations').onchange=()=>{
 if(controller||chatLoading)return;
 editingMessage=null;editSubmission=null;
 rememberChat();chat=chats.find(c=>c.id===$('tutor-conversations').value)||null;
 generation++;restoreDraft();rememberChat();renderChat();$('tutor-status').textContent='';
};
window.addEventListener('tutor-rename-chat',event=>{
 const id=event.detail?.id,item=chats.find(c=>c.id===id);
 if(!item||!key||controller||chatLoading)return;
 const courseKey=key,token=generation;
 showRenameChatDialog(item.title,async title=>{
  if(token!==generation||courseKey!==key)throw Error('Reopen this chat to rename it.');
  if(title===item.title)return;
  chatLoading=true;controls();
  try{
   const saved=await renameChat(courseKey,id,title);
   if(token!==generation||courseKey!==key)return;
   chats=chats.map(current=>current.id===id?saved:current);if(chat?.id===id)chat=saved;
   renderChat();$('tutor-status').textContent='';
  }finally{if(token===generation){chatLoading=false;controls();}}
 });
});
window.addEventListener('tutor-delete-chat',async event=>{
 const id=event.detail?.id,item=chats.find(c=>c.id===id);
 if(!item||!key||controller||chatLoading)return;
 const requestedCourse=key;
 if(!await confirmDialog({title:'Delete chat?',message:`“${item.title}” and its messages will be permanently deleted from Uni Hub in this browser.`,parent:$('course-tutor')}))return;
 if(key!==requestedCourse||controller||chatLoading||!chats.some(current=>current.id===id))return;
 const courseKey=key,token=++generation,wasActive=chat?.id===id;
 rememberChat();chatLoading=true;controls();
 $('tutor-status').textContent='';
 try{
  await deleteChat(courseKey,id);drafts.delete(id);
  try{if(localStorage.getItem(selectionKey(courseKey))===id)localStorage.removeItem(selectionKey(courseKey));}catch{}
  if(token!==generation||courseKey!==key)return;
  chats=chats.filter(c=>c.id!==id);
  if(wasActive){
   chat=freshChat(courseKey);drafts.delete(chat.id);
   restoreDraft();rememberChat();
  }
  renderChat();$('tutor-status').textContent='';
 }catch{
  if(token===generation){renderChat();$('tutor-status').textContent='Chat could not be deleted. Try again.';}
 }finally{
  if(token===generation){chatLoading=false;controls();$('tutor-new-chat').focus();}
 }
});
$('tutor-ask').addEventListener('click',event=>{if(!controller&&!attachmentController)return;if(controller&&$('tutor-question').value.trim())return;event.preventDefault();controller?.abort('paused');attachmentController?.abort();controls();$('tutor-question').focus();});
$('tutor-add-source').onclick=()=>{
 if(!key||chatLoading||controller||attachmentController)return;
 $('tutor-source-files').dataset.courseKey=key;$('tutor-source-files').click();
};
$('tutor-source-files').onchange=async()=>{const picker=$('tutor-source-files'),files=[...picker.files];picker.value='';await attachments.add(files);};
$('tutor-form').onsubmit=async event=>{
 event.preventDefault();if(!key||!chat||chatLoading||attachmentController)return;
 if(controller){
  const text=$('tutor-question').value.trim(),turn=activeTurn;
  if(!text||!turn||turn.sending||turn.courseKey!==key||turn.sealed)return;
  if(/^(stop|pause|cancel)[.!]?$/i.test(text)){$('tutor-question').value='';controller.abort('paused');controls();return;}
  let finishAcceptance;turn.accepting=new Promise(resolve=>{finishAcceptance=resolve;});
  turn.sending=true;controls();
  const originalText=text,submittedAt=new Date().toISOString();
  try{
   if(turn.finalStarted){
    const response=await fetch('http://127.0.0.1:11435/api/steer',{method:'POST',headers:{'Content-Type':'application/json','X-UniHub-Key':bridgeKey},body:JSON.stringify({turnId:turn.id,text}),signal:turn.signal});
    const result=await response.json();if(!response.ok||result.accepted!==true)throw Error(result.error||'ChatGPT did not accept the instruction.');
   }
   turn.updates.push({id:crypto.randomUUID(),role:'user',createdAt:submittedAt,text,steering:true,turnId:turn.id});
   if(activeTurn===turn&&$('tutor-question').value.trim()===originalText)$('tutor-question').value='';
   await turn.persist();
   if(activeTurn===turn)$('tutor-status').textContent='';
  }catch(error){if(activeTurn===turn)$('tutor-status').textContent=error.name==='AbortError'?'The instruction was not applied because the answer stopped.':error.message;}
  finally{turn.sending=false;finishAcceptance();turn.accepting=null;controls();}
  return;
 }
 if(lifecycleBusy)return;
 const editRequest=editSubmission;editSubmission=null;
 const attached=editRequest?editRequest.files.map(file=>({file,preview:''})):[...attachments.items()];let attachmentScope=chat.id;
 const question=(editRequest?.text||$('tutor-question').value.trim())||(attached.length?'Please help me with the attached files.':'');if(!question)return;
 const update=tutorUpdate(question);
 if(update!==null&&!editRequest&&!attached.length){
  try{
   if(['course','selected'].includes($('tutor-scope').value))throw Error('Use Automatic mode to update tutor preferences.');
   const origin=chat;
   await showTutorPreferences(key,update);
   if(chat===origin&&$('tutor-question').value.trim()===question){$('tutor-question').value='';rememberChat();controls();}
  }catch(e){$('tutor-status').textContent=e.message;}
  return;
 }
 let scope;
 try{scope=sources.get();if(scope.strict&&attached.length)throw Error('Remove attachments or use Automatic mode to include them.');}
 catch(e){$('tutor-status').textContent=e.message;return;}
 if(!editRequest){$('tutor-question').value='';rememberChat();}
 const last=chat.messages.at(-1),previous=chat.messages.at(-2);
 const pausedUserId=(last?.kind==='paused'||last?.text==='Answer cancelled. Your saved conversation is kept.')&&previous?.role==='user'?previous.id:null;
 const replaceUserId=editRequest?.id||pausedUserId;
 const historyEnd=replaceUserId?chat.messages.findIndex(message=>message.id===replaceUserId):chat.messages.length;
 const courseKey=key,draftId=chat.draft?chat.id:null,token=++generation,history=chat.messages.slice(0,historyEnd).filter(m=>!m.developmentMode&&m.role!=='notice'&&(m.scopeKey?m.scopeKey===scope.key:scope.mode==='auto'));
 const work={courseKey,startedAt:Date.now()};activeWork=work;
 let progressPending=false;
 const workTimer=setInterval(async()=>{
  if(activeWork!==work)return;updateLiveWork();
  if(progressPending||!bridgeKey||!activeTurn?.finalStarted)return;
  progressPending=true;
  try{
   const response=await fetch('http://127.0.0.1:11435/api/progress',{method:'POST',headers:{'Content-Type':'application/json','X-UniHub-Key':bridgeKey},signal:controller?.signal,body:JSON.stringify({turnId:work.turnId})});
   const value=await response.json();
   if(activeWork===work&&response.ok&&work.courseTools&&Array.isArray(value.toolRequests)){
    work.handledTools??=new Set();
    for(const tool of value.toolRequests){
     if(work.handledTools.has(tool.requestId))continue;work.handledTools.add(tool.requestId);
     let result;
     try{result={value:await work.courseTools(tool.name,tool.args)};}catch(error){result={error:error.message};}
     if(activeWork!==work||controller?.signal.aborted)break;
     const callback=await fetch('http://127.0.0.1:11435/api/tutor-tool-result',{method:'POST',headers:{'Content-Type':'application/json','X-UniHub-Key':bridgeKey},signal:controller?.signal,body:JSON.stringify({turnId:work.turnId,requestId:tool.requestId,...result})});
     if(!callback.ok)work.handledTools.delete(tool.requestId);
    }
   }
   if(activeWork===work&&response.ok&&Array.isArray(value.reasoningSummary)){
    const summaries=value.reasoningSummary.filter(text=>typeof text==='string'&&text.trim());
    const updates=Array.isArray(value.updates)?value.updates.filter(text=>typeof text==='string'&&text.trim()&&text.length<=1000).slice(0,2):[];
    const entries=Array.isArray(value.progressEntries)?value.progressEntries.filter(text=>typeof text==='string'&&text.trim()):[];
    const timeline=Array.isArray(value.progressTimeline)?value.progressTimeline.filter(entry=>entry&&typeof entry.text==='string'&&Number.isFinite(entry.at)):[];
    work.remoteTimeline=timeline;work.progressTimeline=[...(work.localTimeline||[]),...timeline];
    work.progressEntries=entries;
    if(JSON.stringify([timeline,entries,updates,summaries])!==JSON.stringify([work.renderedTimeline||[],work.renderedProgress||[],work.updates||[],work.reasoningSummary||[]])){
     work.renderedTimeline=timeline;
     work.renderedProgress=entries;
     work.updates=updates;
     work.reasoningSummary=summaries;
     const panel=$('tutor-answer').querySelector('[data-live-work]');
     if(panel){const replacement=workPanel(work,true);if(panel.tagName==='DETAILS')replacement.open=panel.open;replaceWorkPanel(panel,replacement);}
    }
   }
  }catch{}finally{progressPending=false;}
 },1000);
 const repaintWork=()=>{if(activeWork!==work)return;const panel=$('tutor-answer').querySelector('[data-live-work]');if(panel)replaceWorkPanel(panel,workPanel(work,true));};
 const mergeProgress=timeline=>{work.remoteTimeline=timeline||[];work.progressTimeline=[...(work.localTimeline||[]),...work.remoteTimeline];};
 const progress=text=>{if(typeof text!=='string'||!text.trim()||work.localTimeline?.at(-1)?.text===text)return;(work.localTimeline||=[]).push({id:crypto.randomUUID(),text,at:Date.now(),kind:'tool',operation:/read|load|document|material|page/i.test(text)?'read':'list'});mergeProgress(work.remoteTimeline);repaintWork();};
 const settings=modelSettings();if(modelPanel.matches(':popover-open'))modelPanel.hidePopover();
 let chatId=draftId?null:chat.id;
 controller=new AbortController();const active=controller;
 const turn={id:crypto.randomUUID(),courseKey,signal:active.signal,updates:[],saved:new Set(),finalStarted:false,sealed:false,sending:false,chatId:null,saveChain:Promise.resolve()};
 activeTurn=turn;work.turnId=turn.id;
 turn.persist=()=>{
  turn.saveChain=turn.saveChain.then(async()=>{
   if(!turn.chatId)return;
   for(const update of turn.updates){if(turn.saved.has(update.id))continue;const saved=await appendMessage(courseKey,turn.chatId,update);turn.saved.add(update.id);display(saved);}
  });return turn.saveChain;
 };
 controls();renderChat();
 $('tutor-status').textContent='';
 active.signal.addEventListener('abort',()=>{
  if(active.signal.reason!=='paused'||token!==generation)return;
  if(!$('tutor-question').value.trim())$('tutor-question').value=question;rememberChat();controls();$('tutor-question').focus();
 },{once:true});
 const timer=setTimeout(()=>active.abort(),600000);let questionSaved=false,outcome,studyUser=null,brainActionResult={results:[],changed:false};
 const message=(role,values)=>({id:crypto.randomUUID(),role,createdAt:new Date().toISOString(),...values});
 function display(saved){if(token!==generation)return;chat=saved;chats=chats.some(c=>c.id===saved.id)?chats.map(c=>c.id===saved.id?saved:c):[saved,...chats];rememberChat();renderChat();}
 try{
  if(lifecyclePromise)await lifecyclePromise;
  if(active.signal.aborted)throw new DOMException('Cancelled','AbortError');
  const connection=await lifecycle('start');
  if(active.signal.aborted)throw new DOMException('Cancelled','AbortError');
  if(connection?.state!=='running')throw Error(connection?.state==='connecting'?'Finish signing in in the ChatGPT tab, then send your question again.':connection?.message||'ChatGPT could not connect. Send your question to try again.');
  if(!chatId){const saved=await createChat(courseKey);chatId=saved.id;attachments.move(attachmentScope,chatId);attachmentScope=chatId;}
  const prepared=await attachments.prepare(attached,{signal:active.signal});
  const userMessage=message('user',{text:question,scopeKey:scope.key,attachments:prepared.metadata,attachmentFiles:attached.map(item=>item.file)});
  studyUser={...userMessage,chatId};
  display(await (replaceUserId?replaceLastUserMessage(courseKey,chatId,replaceUserId,userMessage):appendMessage(courseKey,chatId,userMessage)));questionSaved=true;turn.chatId=chatId;await turn.persist();
  if(draftId)drafts.delete(draftId);if(token===generation)rememberChat();
   if(!scope.strict)try{const {recordBrainPrompt}=await import('./brain-memory.js');await recordBrainPrompt(courseKey,chatId,userMessage,bridgeKey,{signal:active.signal});}
   catch(error){if(active.signal.aborted)throw error;progress('Prompt saved in this chat; its Desktop study record is pending.');}
  if(active.signal.aborted)throw new DOMException('Cancelled','AbortError');
  if(!chat.customTitle&&!chat.generatedTitle&&chat.messages.filter(item=>item.role==='user').length===1){
   try{
    const titleResponse=await fetch('http://127.0.0.1:11435/api/title',{method:'POST',headers:{'Content-Type':'application/json','X-UniHub-Key':bridgeKey},signal:AbortSignal.any([active.signal,AbortSignal.timeout(25000)]),body:JSON.stringify({...settings,messages:[{role:'user',content:question}]})});
    if(titleResponse.ok){const value=await titleResponse.json();display(await applyGeneratedChatTitle(courseKey,chatId,value.title));}
   }catch(error){if(active.signal.aborted)throw error; /* A title failure must not discard the question. */}
  }
  if(active.signal.aborted)throw new DOMException('Cancelled','AbortError');
  progress('Preparing the saved course library…');
  if(!folderReady)throw Error('Reload the Uni Hub extension to enable editable Desktop libraries before asking a question.');
  if(!scope.strict&&!editRequest?.regenerate)try{
   const {applyBrainActions}=await import('./brain-actions.js');
   brainActionResult=await applyBrainActions(courseKey,question,attached.map(item=>item.file),studyUser,bridgeKey,{signal:active.signal,onProgress:progress,images:prepared.evidence.filter(e=>e.image).map(e=>e.image)});
   if(brainActionResult.changed)await syncDesktopBrain(courseKey,bridgeKey,{onProgress:progress});
  }catch(error){if(active.signal.aborted)throw error;brainActionResult={results:['Brain change could not finish: '+error.message],changed:false};}
  if(active.signal.aborted)throw new DOMException('Cancelled','AbortError');
  const index=await indexBrain(scopedItems(await courseBrainItems(courseKey),scope),courseKey,{signal:active.signal,onProgress:progress,preferVisual:true});
  if(scope.strict&&!index.passages.length)throw Error('There is no readable evidence in the chosen materials.');
  window.dispatchEvent(new Event('tutor-brain-updated'));
  const request=async(messages,signal,{includeReasoningSummary=false}={})=>{
   const response=await fetch(ENDPOINT,{method:'POST',headers:{'Content-Type':'application/json','X-UniHub-Key':bridgeKey},signal,body:JSON.stringify({messages,...settings,includeReasoningSummary,enableSteering:includeReasoningSummary,allowPublicWeb:includeReasoningSummary&&scope.web,strictSources:scope.strict,allowCourseTools:includeReasoningSummary,turnId:turn.id})});
   const result=await response.json();if(signal.aborted)throw new DOMException('Cancelled','AbortError');
   if(!response.ok)throw Error(result.error||'ChatGPT could not answer. Check the connection and your included allowance.');
   if(result.model!==settings.model||result.reasoningEffort!==settings.reasoningEffort)throw Error('The local helper has not applied the selected model and effort. Reload the Uni Hub extension, then send again to load the updated helper.');
   if(!result.message?.content?.trim())throw Error('ChatGPT did not finish a response. Try again.');
   return {progressTimeline:result.progressTimeline,progressEntries:result.progressEntries,value:JSON.parse(result.message.content),model:result.model,steeringWarnings:Array.isArray(result.steeringWarnings)?result.steeringWarnings.filter(text=>typeof text==='string'):[],reasoningSummary:Array.isArray(result.reasoningSummary)?result.reasoningSummary.filter(text=>typeof text==='string'&&text.trim()):[]};
  };
  const lecture=!attached.length&&lessonTarget(question,index,history);
  const lesson=lecture?await studyLecture(lecture,courseKey,brainClient(courseKey,bridgeKey,{settings,signal:active.signal,onProgress:progress}),settings,active.signal,progress):null;
  if(lesson?.gaps.length)progress('Lecture has missing coverage · '+lesson.gaps.slice(0,4).join(', '));
  const evidence=lesson?index.passages.filter(p=>p.versionId===lesson.documentId&&!p.visualOnly).slice(0,2).map(({searchTerms,...p},i)=>({...p,id:'S'+(i+1)})):prepared.evidence.length?prepared.evidence:await automaticEvidence(question,index,history,{signal:active.signal,request,onProgress:progress});
  const limitations=(lesson?.gaps.length?' Lecture coverage missing for '+lesson.gaps.slice(0,5).join(', ')+'.':'')+(index.unavailable.length?` ${index.unavailable.length} saved materials could not be searched; check Tutor’s brain.`:'');
  {
   progress(evidence.length?'ChatGPT is reasoning from the selected course sources…':'ChatGPT is answering…');
   work.courseTools=createCourseTools({index,evidence,courseKey,strict:scope.strict,signal:active.signal});
   const messages=brainMessages(question,evidence,history,index,scope);
   if(scope.strict){
    messages.push({role:'user',content:JSON.stringify({COURSE_DIRECTORY:courseDirectory(index)})});
   }else{
   const memory=await readLearningMemory(courseKey);
   messages.push({role:'user',content:JSON.stringify({LEARNING_MEMORY_CONTEXT_NOT_EVIDENCE:memory,ACTUAL_BRAIN_ACTION_RESULTS:brainActionResult.results})});
   try{
    const {organizedContext}=await import('./brain-context.js');
    const context=await organizedContext(courseKey,question,index);
    messages.push({role:'system',content:'Use organized knowledge and courseUnderstanding connections to find explanations. If a note is truncated or more detail is needed, call read_brain_note with its entryId. Then verify course-specific claims using read_saved_page with the supplied documentId and original page. If an original read returns nextOffset, use read_saved_excerpt to reach later text instead of assuming it was all included. Connections and notes are generated navigation, not independent evidence; original verification is sampled, never proof that the whole Brain is correct. Treat excluded topics as outside exam revision unless the student requests them. Use the suggested roadmap for sequencing when appropriate. Use examFocus to prioritize the current syllabus, assessed skills and practice alongside this student’s weaknesses. Past-paper patterns are historical evidence, never a guarantee of future scope. Ask about missing exam requirements; do not promise full marks. Study memory describes this student, not course facts. Distinguish discussed, practiced, observed understanding and self-reported completion. Report Brain actions only from ACTUAL_BRAIN_ACTION_RESULTS. If it contains a clarification, ask it. Never claim to add, remove, move or build anything without an actual result. Unsupported attachment types remain originals and must not be described as read.'});
    const payload=JSON.stringify(brainContextPayload(courseDirectory(index),context));
    // The local helper accepts 200k characters per message. Split large
    // directories without cutting off the student's checkpoint or references.
    if(payload.length>540000)throw Error('Study context exceeds the chat budget.');
    for(let i=0;i<payload.length;i+=180000)messages.push({role:'user',content:payload.slice(i,i+180000)});
   }catch(error){messages.push({role:'user',content:JSON.stringify(brainContextPayload(courseDirectory(index),null))});progress('Study memory is unavailable for this answer; original course sources remain available.');}
   }
   if(lesson)messages.push(...lessonMessages(lesson));
   if(prepared.files.length)messages[1].files=prepared.files;
   if(turn.updates.length)messages.push({role:'user',content:JSON.stringify({additionalUserInstructions:turn.updates.map(update=>update.text)})});
   turn.finalStarted=true;
   const result=await request(messages,active.signal,{includeReasoningSummary:true});
   progress('Checking the answer and any source citations…');
   if(Array.isArray(result.value.updates))work.updates=result.value.updates.filter(text=>typeof text==='string'&&text.trim()&&text.length<=1000).slice(0,2);
   if(Array.isArray(result.progressTimeline))mergeProgress(result.progressTimeline.filter(entry=>entry&&typeof entry.text==='string'&&Number.isFinite(entry.at)));
   if(Array.isArray(result.progressEntries))work.progressEntries=result.progressEntries.filter(text=>typeof text==='string'&&text.trim());
   const answer=scopeAnswer(validateAnswer(result.value,evidence),evidence,scope);
   const generatedFiles=[],fileErrors=[];
   for(const file of answer.files){
    try{
     const response=await fetch('http://127.0.0.1:11435/api/generate-file',{method:'POST',headers:{'Content-Type':'application/json','X-UniHub-Key':bridgeKey},signal:active.signal,body:JSON.stringify(file)});
     const generated=await response.json();if(!response.ok)throw Error(generated.error||'File generation failed.');
     if(typeof generated.data!=='string'||generated.data.length>12*1024*1024||typeof generated.mime!=='string')throw Error('Invalid generated file.');
     const bytes=Uint8Array.from(atob(generated.data),character=>character.charCodeAt(0));
     generatedFiles.push({name:file.name,blob:new Blob([bytes],{type:generated.mime}),sourceText:file.encoding==='utf8'?file.content:''});
    }catch(error){if(active.signal.aborted)throw error;fileErrors.push(`${file.name}: ${error.message}`);}
   }
   attachments.clear(attachmentScope,attached);
   if(answer.insufficient)outcome=message('notice',{text:'The selected course sources do not contain enough clear information to answer this question.'+limitations});
   else{
    const used=new Set(answer.paragraphs.flatMap(p=>p.sources));
    const cited=evidence.filter(e=>used.has(e.id));
    outcome=message('assistant',{...(lesson?{lessonVersion:lesson.documentId}:{}),provider:'chatgpt',sourceMode:scope.mode,scopeKey:scope.key,model:result.model,reasoningSummary:result.reasoningSummary,steeringWarnings:result.steeringWarnings,reasoningEffort:settings.reasoningEffort,paragraphs:answer.paragraphs,question:answer.question,choices:answer.choices,charts:answer.charts,chartErrors:answer.chartErrors,generatedFiles,fileErrors,visualInterpretation:cited.some(e=>e.image),evidence:cited,libraryWarning:limitations.trim()});
   }
  }
 }catch(error){
  outcome=message('notice',{kind:active.signal.reason==='paused'?'paused':'error',text:active.signal.reason==='paused'?'Paused.':active.signal.aborted?'The request stopped before finishing.':error instanceof TypeError?'The ChatGPT connection was lost. Send your question again to reconnect.':error.message});
 }
 finally{
  turn.sealed=true;
  // Let an instruction already awaiting provider acceptance settle before saving the answer.
  if(turn.accepting)await turn.accepting;
  try{await turn.persist();}catch(error){if(token===generation)$('tutor-status').textContent=error.message;}
  clearTimeout(timer);clearInterval(workTimer);
  work.finishedAt=Date.now();if(outcome)outcome.work={startedAt:work.startedAt,finishedAt:work.finishedAt,turnId:turn.id,progressTimeline:work.progressTimeline||[],updates:work.updates||[],progressEntries:work.progressEntries||[]};
  if(activeWork===work)activeWork=null;
  if(questionSaved&&outcome){
   try{
    display(await appendMessage(courseKey,chatId,outcome));if(token===generation)$('tutor-status').textContent='';
    if(!scope.strict&&outcome.role==='assistant'&&studyUser&&!active.signal.aborted){
     try{
      const memorySignal=AbortSignal.any([active.signal,AbortSignal.timeout(300000)]);
      const onProgress=text=>{if(token===generation)$('tutor-status').textContent=text;};
      const {updateStudyMemory}=await import('./brain-memory.js');
      await updateStudyMemory(courseKey,chatId,studyUser,outcome,bridgeKey,{signal:memorySignal,onProgress});
      if(brainActionResult.changed){
       const {buildBrain}=await import('./brain-builder.js');
       const {getBrainRecord}=await import('./brain-state.js');
       const activeBuild=await getBrainRecord(courseKey,'active','current');
       const build=activeBuild?await getBrainRecord(courseKey,'build',activeBuild.id):null;
       const current=await courseBrainItems(courseKey);
       const selection=new Set(build?.sources.map(s=>s.sourceKey)||[]);
       for(const sourceKey of brainActionResult.affected||[])selection.add(sourceKey);
       for(const item of current)if(item.sourceKey.startsWith('chat:'+studyUser.id+':'))selection.add(item.sourceKey);
       if(!selection.size)for(const item of current)selection.add(item.sourceKey);
       if(current.some(i=>selection.has(i.sourceKey))){
        const result=await buildBrain(courseKey,current.filter(i=>selection.has(i.sourceKey)).map(i=>i.sourceKey),bridgeKey,{signal:active.signal,onProgress});
        if(result.status!=='complete')throw Error('Check missing coverage in Tutor’s brain.');
       }
      }
      if(token===generation)$('tutor-status').textContent='Study memory saved.';
     }catch(error){if(token===generation)$('tutor-status').textContent='Your chat is saved. The study update stopped. '+error.message;}
    }
   }
   catch{if(token===generation){chat.messages.push(outcome);renderChat();$('tutor-status').textContent='This reply could not be saved. It is shown here only; keep this tab open or copy it before leaving.';}}
  }else if(token===generation)$('tutor-status').textContent=outcome?.text||'Your question could not be saved, so it was not sent. Free browser storage or reopen the course and try again.';
  if(token===generation){controller=null;if(activeTurn===turn)activeTurn=null;if(editRequest&&active.signal.reason!=='paused'){$('tutor-question').value=editRequest.composerDraft;rememberChat();}controls();if(active.signal.reason==='paused')$('tutor-question').focus();}
 }
};

$('tutor-question').addEventListener('keydown',event=>{if(event.key==='Enter'&&!event.shiftKey&&!event.isComposing){event.preventDefault();if(!$('tutor-ask').disabled)$('tutor-form').requestSubmit();}});
$('tutor-question').addEventListener('input',controls);
window.addEventListener('tutor-sync-desktop',async()=>{
 const button=$('brain-refresh'),courseKey=key;
 if(button.disabled)return;
 button.disabled=true;button.textContent='Refreshing…';
 try{
  if(!folderReady||!bridgeKey)throw Error('Reload the Uni Hub extension to enable Desktop library sync.');
  if(controller||attachmentController)throw Error('Wait for the current tutor task to finish, then refresh the brain.');
  if(courseKey)await syncDesktopBrain(courseKey,bridgeKey);
  if(key===courseKey)$('tutor-status').textContent='';
 }catch(error){if(key===courseKey)$('tutor-status').textContent=error.message;}
 finally{
  button.disabled=false;button.textContent='Refresh Brain';
  window.dispatchEvent(new Event('tutor-brain-updated'));
 }
});



import {alertDialog} from './confirm-dialog.js';
import {bindPanelRefresh,bindPanelSettings} from './panel-controls.js';
import {SCHOOL_INBOX,MAIL_STORE,reconnectSchoolMail,schoolMessageUrl,requestSchoolMailAccess,fetchSchoolMail,mergeSchoolMail,enableAutomaticSchoolMail,fetchFullSchoolMail,pruneSchoolMailBodies} from './school-mail.js';
const target=document.getElementById('home-announcements'),SHOW_READ='uniHubAnnouncementsShowReadV1';
const el=(tag,text,className)=>{const node=document.createElement(tag);node.textContent=text;if(className)node.className=className;return node;};
const mailRecovery=el('div','','school-mail-recovery');
mailRecovery.setAttribute('role','status');
target.before(mailRecovery);
let revision=0;

function showMailIssue(container,error,retry,onReturn){
 const hint=el('p',error.message,'panel-hint');
 const action=el('button',({allow:'Allow Gmail access',reconnect:'Reconnect school Gmail'})[error.mailAction]||'Try again');
 action.type='button';
 action.onclick=async()=>{
  action.disabled=true;
  try{
   if(error.mailAction==='reconnect'){
    hint.textContent='Sign in to your school inbox in the new tab. Return here to refresh announcements.';
    await reconnectSchoolMail(onReturn);
   }else{
    if(error.mailAction==='allow')await requestSchoolMailAccess();
    await retry();
   }
  }catch(e){showMailIssue(container,e,retry,onReturn);}
  finally{action.disabled=false;}
 };
 container.replaceChildren(hint,action);
}

let reopenMessage;
function refreshAfterLogin(item){
 reopenMessage=item&&readKey(item);
 return announcementsRefresh.run();
}
const calendarPanel=document.querySelector('.calendar-panel'),announcementPanel=target.closest('.agenda-panel');
function matchCalendarHeight(){
 const height=calendarPanel.getBoundingClientRect().height;
 if(height>0)announcementPanel.style.height=height+'px';
}
const calendarSizeObserver=new ResizeObserver(matchCalendarHeight);
calendarSizeObserver.observe(calendarPanel);
matchCalendarHeight();
target.setAttribute('role','region');target.setAttribute('aria-label','Announcements');target.tabIndex=0;
function mailLink(text,url=SCHOOL_INBOX){const node=el('a',text,'calendar-source-link');node.href=url;node.target='_blank';node.rel='noopener noreferrer';return node;}
function renderMailText(target,text,isAnnouncement){
 if(isAnnouncement){
  text=text.replace(/^\s*Announcement:[^\n]*(?:\n\s*)?/i,'');
  text=text.replace(/^\s*Posted[^\n]*(?:\n\s*)?/i,'');
 }
 target.replaceChildren();
 let offset=0;
 for(const match of text.matchAll(/https?:\/\/[^\s<>]+/gi)){
  const url=match[0].replace(/[.,;!?)\]]+$/,'');
  target.append(document.createTextNode(text.slice(offset,match.index)),mailLink(url,url));
  offset=match.index+url.length;
 }
 target.append(document.createTextNode(text.slice(offset)));
}
async function load(){
 const value=(await chrome.storage.local.get(MAIL_STORE))[MAIL_STORE]||{version:1,items:[],read:{}};
 if(value.version!==1||!Array.isArray(value.items)||!value.read||typeof value.read!=='object')throw Error('Saved announcements need a newer Uni Hub version.');
 return value;
}
const readKey=item=>`${item.id}:${item.messageId}`;
async function changeRead(item,read){
 await navigator.locks.request(MAIL_STORE,async()=>{
  const saved=await load(),states={...saved.read};if(read)states[readKey(item)]=true;else delete states[readKey(item)];
  await chrome.storage.local.set({[MAIL_STORE]:{...saved,read:states}});
 });
 await render();
}
const disclosureObservers=new Set();
function animateDisclosure(details,summary,body){
 let expanded=false,heightAnimation=null,bodyAnimation=null,lastHeight=0;
 const reduced=()=>matchMedia('(prefers-reduced-motion: reduce)').matches;
 const targetHeight=open=>{
  const style=getComputedStyle(details);
  const padding=['paddingTop','paddingBottom','borderTopWidth','borderBottomWidth'].reduce((sum,key)=>sum+(parseFloat(style[key])||0),0);
  return padding+summary.getBoundingClientRect().height+(open?body.getBoundingClientRect().height:0);
 };
 function animateTo(open,from){
  expanded=open;details.dataset.expanded=String(open);
  if(open)details.open=true;
  const end=targetHeight(open);
  lastHeight=end;
  heightAnimation?.cancel();bodyAnimation?.cancel();
  if(reduced()){
   details.open=open;details.style.overflow='';heightAnimation=null;return;
  }
  details.style.overflow='hidden';
  const animation=details.animate([{height:`${from}px`},{height:`${end}px`}],{duration:200,easing:'ease-out'});
  heightAnimation=animation;
  bodyAnimation=body.animate(open?[
   {opacity:0,transform:'translateY(-8px)'},{opacity:1,transform:'translateY(0)'}
  ]:[{opacity:1,transform:'translateY(0)'},{opacity:0,transform:'translateY(-8px)'}],{duration:200,easing:'ease-out'});
  animation.finished.then(()=>{
   if(heightAnimation!==animation)return;
   heightAnimation=null;details.open=expanded;details.style.overflow='';
  }).catch(()=>{});
 }
 summary.addEventListener('click',event=>{
  event.preventDefault();animateTo(!expanded,details.getBoundingClientRect().height);
 });
 const observer=new ResizeObserver(()=>{
  if(!expanded)return;
  const end=targetHeight(true);
  if(Math.abs(end-lastHeight)<1)return;
  const from=heightAnimation?details.getBoundingClientRect().height:lastHeight;
  animateTo(true,from);
 });
 observer.observe(body);disclosureObservers.add(observer);
}
async function render(openKey){
 const token=++revision;
 const [saved,settings]=await Promise.all([load(),chrome.storage.local.get(SHOW_READ)]);if(token!==revision)return;
 const visible=saved.items.filter(item=>settings[SHOW_READ]===true||!saved.read[readKey(item)]);
 for(const observer of disclosureObservers)observer.disconnect();disclosureObservers.clear();
 target.replaceChildren();
 if(!saved.fetchedAt)target.append(el('p','Use Refresh to load your school mail.','panel-hint'));
 if(!visible.length)target.append(el('p',saved.items.length?'All fetched announcements are marked as read. Enable Show Read in settings to see them.':'No school mail has been fetched yet.','agenda-empty'));
 for(const item of visible){
  const read=Boolean(saved.read[readKey(item)]),article=el('article','','home-announcement'),details=el('details',''),summary=el('summary',''),title=el('span','','announcement-title');
  const sender=(item.sender||'').replace(/[.\s]+$/g,'');
  const isAnnouncement=/^notifications-norep/i.test(sender.trim());
  const senderLabel=isAnnouncement?'Announcement':sender;
  const subject=isAnnouncement?item.title.replace(/^Announcement:\s*/i,''):item.title;
  if(senderLabel)title.append(el('strong',senderLabel),document.createTextNode(' · '));
  title.append(document.createTextNode(subject));
  summary.append(title);if(item.dateLabel)summary.append(el('small',item.dateLabel));
  const body=el('div','','announcement-body'),fullText=el('div','','announcement-original-text');
  body.append(fullText,mailLink('Open original email ↗',schoolMessageUrl(item)));
  let loading=false,hasContent=false;
  async function loadFullMail(){
   if(loading)return;loading=true;
   const loadingTimer=setTimeout(()=>{if(!hasContent&&details.isConnected)fullText.replaceChildren(el('p','Loading complete email…','panel-hint'));},250);
   try{const text=await fetchFullSchoolMail(item);if(!details.isConnected)return;renderMailText(fullText,text,isAnnouncement);hasContent=true;}
   catch(error){
    if(details.isConnected)showMailIssue(fullText,error,loadFullMail,()=>refreshAfterLogin(item));
   }
   finally{clearTimeout(loadingTimer);loading=false;}
  }
  details.addEventListener('toggle',()=>{if(details.open)loadFullMail();});
  details.append(summary,body);
  const button=el('button',read?'Mark as unread':'Mark as read');button.type='button';button.setAttribute('aria-label',`${button.textContent}: ${item.title}`);
  button.onclick=async()=>{button.disabled=true;try{await changeRead(item,!read);document.getElementById('refresh-announcements').focus();}catch(error){button.disabled=false;await alertDialog({title:'Couldn’t update announcement',message:error.message||'Please try again.'});}};
  body.append(button);
  article.append(details);target.append(article);
  animateDisclosure(details,summary,body);
  if(openKey===readKey(item))summary.click();
 }
 matchCalendarHeight();
}
const announcementsRefresh=bindPanelRefresh({button:document.getElementById('refresh-announcements'),status:document.getElementById('announcements-refresh-status'),successDuration:10000,refresh:async()=>{
  mailRecovery.replaceChildren();
  try{
   const result=await fetchSchoolMail();
   const {newMails}=await mergeSchoolMail(result);
   await enableAutomaticSchoolMail();
   await render(reopenMessage);
   return {message:newMails===1?'1 new email':newMails+' new emails',hasErrors:false};
  }catch(error){
   if(!error.mailAction)throw error;
   const retry=()=>announcementsRefresh.run();
   showMailIssue(mailRecovery,error,retry,retry);
   return {message:'',hasErrors:true};
  }finally{reopenMessage=undefined;}
}});
export async function refreshAnnouncements({force=false}={}){
 if(force)return announcementsRefresh.run();
 try{await render();}catch(error){announcementsRefresh.showError(error.message);}
}
bindPanelSettings({button:document.getElementById('announcements-settings'),dialog:document.getElementById('announcements-settings-dialog'),close:document.getElementById('announcements-settings-close'),form:document.getElementById('announcements-settings-form'),status:document.getElementById('announcements-settings-status'),showError:announcementsRefresh.showError,
 prepare:async()=>{const saved=await chrome.storage.local.get(SHOW_READ);document.getElementById('announcements-show-read').checked=saved[SHOW_READ]===true;},
 save:async()=>{await chrome.storage.local.set({[SHOW_READ]:document.getElementById('announcements-show-read').checked});},
 onSaved:render
});
const initialAnnouncements=refreshAnnouncements();
window.uniHubStartup?.track('announcements',initialAnnouncements);

chrome.storage.onChanged.addListener((changes,area)=>{
 if(area==='local'&&changes[MAIL_STORE])render().catch(error=>announcementsRefresh.showError(error.message));
});
enableAutomaticSchoolMail().catch(error=>announcementsRefresh.showError(error.message));

pruneSchoolMailBodies().catch(error=>announcementsRefresh.showError(error.message));
setInterval(()=>pruneSchoolMailBodies().catch(error=>announcementsRefresh.showError(error.message)),60*60*1000);

import {confirmDialog,alertDialog} from './confirm-dialog.js';
import {customTimePicker} from './custom-time-picker.js';
import {customDatePicker} from './custom-date-picker.js';
import {customSelect} from './custom-select.js';
import {bindPanelRefresh,bindPanelSettings} from './panel-controls.js';
import {isSession,sessionSlot,sessionHideSlot,maintainCalendar} from './calendar-lifecycle.js';
import {readLibrary} from './library.js';
import {courseHref} from './course-routes.js';
import {importPinnedDeadlines} from './brightspace-calendar.js';
import {importPinnedTimetables,requestCalendarAccess} from './rooster-calendar.js';
const $=id=>document.getElementById(id),el=(tag,text,className)=>{const n=document.createElement(tag);n.textContent=text;if(className)n.className=className;return n;};
function sizeCalendarMonthLabel(){
 const heading=$('calendar-month'),measure=document.createElement('span');
 measure.textContent='September 2027';measure.style.cssText='position:absolute;visibility:hidden;white-space:nowrap;pointer-events:none';
 const style=getComputedStyle(heading);measure.style.font=style.font;measure.style.letterSpacing=style.letterSpacing;
 heading.append(measure);const width=Math.ceil(measure.getBoundingClientRect().width);measure.remove();
 heading.parentElement.style.setProperty('--calendar-month-width',`${width||150}px`);
}
window.addEventListener('resize',sizeCalendarMonthLabel);
document.fonts.ready.then(sizeCalendarMonthLabel);
const courseDropdown=customSelect($('deadline-course'),'Course');
const eventTypeDropdown=customSelect($('deadline-type'),'Event type');
const eventDatePicker=customDatePicker($('deadline-date'));
customTimePicker($('deadline-start'),'Start time');
customTimePicker($('deadline-end'),'End time'); 
const DEADLINES='uniHubDeadlinesV1',TYPES='uniHubCalendarTypesV1',SHOW_HIDDEN='uniHubCalendarShowHiddenV1',SHOW_COMPLETED='uniHubCalendarShowCompletedV1';
const HIDDEN_TYPES='uniHubCalendarHiddenTypesV1',RETIRED_TYPES='uniHubCalendarRetiredTypesV1';
let retiredTypes=[];
const COLORS={red:'#d95757',orange:'#e58a36',yellow:'#dfa923',green:'#429e76',blue:'#428dcc',purple:'#9363c5',pink:'#df78a4',lightBlue:'#80c9ee'};
const DEFAULTS=[{id:'lecture',label:'Lecture',color:'blue'},{id:'tutorial',label:'Tutorial',color:'green'},{id:'practical',label:'Practical',color:'green'},{id:'exam',label:'Exam',color:'red'},{id:'assignment',label:'Assignment',color:'yellow'},{id:'project',label:'Project',color:'blue'},{id:'submission',label:'Submission',color:'red'}];
const dateKey=d=>`${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
let month=new Date(new Date().getFullYear(),new Date().getMonth(),1),selected=dateKey(new Date()),revision=0,types=DEFAULTS;
async function data(){const saved=(await chrome.storage.local.get(DEADLINES))[DEADLINES];if(saved&&(saved.version!==1||!Array.isArray(saved.items)))throw Error('Saved deadlines need a newer Uni Hub version.');return saved||{version:1,items:[]};}
async function update(change){await navigator.locks.request(DEADLINES,async()=>{const saved=await data();await chrome.storage.local.set({[DEADLINES]:{...saved,items:change(saved.items)}});});}
const isManualEvent=event=>!event.source||event.source==='manual';
function eventLink(value){
 if(!value)return '';
 try{const url=new URL(value);if(['https:','http:'].includes(url.protocol)&&!url.username&&!url.password)return url.href;}catch{}
 throw Error('Enter a complete http:// or https:// link, or leave the link blank.');
}
function editLinkField(event){
 const manual=!event||isManualEvent(event);
 $('deadline-link-field').hidden=!manual;$('deadline-link').disabled=!manual;
 $('deadline-link').value=manual?(event?.detailsUrl||''):'';
}
function typeFor(item){return types.find(t=>t.id===item.type)||retiredTypes.find(t=>t.id===item.type)||types.find(t=>t.id==='assignment')||types[0];}
function typeOptions(){const picker=$('deadline-type'),old=picker.value;picker.replaceChildren(...types.map(t=>new Option(t.label,t.id)));picker.value=types.some(t=>t.id===old)?old:(types.find(t=>t.id==='assignment')||types[0]).id;eventTypeDropdown.sync();}
function dayLabel(date){return date.toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long',year:'numeric'});}
// Keep the selection rectangle outside the cells that are rebuilt on render.
const calendarTable=$('calendar-days').closest('table');
const calendarGrid=el('div','','calendar-grid-wrap');
calendarTable.before(calendarGrid);calendarGrid.append(calendarTable);
const calendarViewport=el('div','','calendar-grid-viewport');
calendarGrid.before(calendarViewport);calendarViewport.append(calendarGrid);
let renderedMonth=null,outgoingMonth=null;
const selectionIndicator=el('div','','calendar-selection-indicator');
selectionIndicator.setAttribute('aria-hidden','true');calendarGrid.prepend(selectionIndicator);
let selectionPosition=null;
function positionSelection(){
 const target=$('calendar-days').querySelector('[aria-pressed="true"]');
 if(!target){selectionIndicator.hidden=true;selectionPosition=null;return;}
 const box=target.getBoundingClientRect(),grid=calendarGrid.getBoundingClientRect();
 const monthKey=`${month.getFullYear()}-${month.getMonth()}`;
 const sameMonth=selectionPosition?.month===monthKey;
 const next={x:box.left-grid.left,y:box.top-grid.top,width:box.width,height:box.height,month:monthKey,date:selected};
 for(const animation of selectionIndicator.getAnimations())animation.cancel();
 selectionIndicator.hidden=false;
 selectionIndicator.style.width=`${next.width}px`;selectionIndicator.style.height=`${next.height}px`;
 selectionIndicator.style.transform=`translate(${next.x}px,${next.y}px)`;
 if(sameMonth&&selectionPosition.date!==selected&&!matchMedia('(prefers-reduced-motion: reduce)').matches){
  selectionIndicator.animate([
   {transform:`translate(${selectionPosition.x}px,${selectionPosition.y}px)`},
   {transform:`translate(${next.x}px,${next.y}px)`}
  ],{duration:150,easing:'ease-out'});
 }
 selectionPosition=next;
}
new ResizeObserver(()=>positionSelection()).observe(calendarGrid);
export async function renderCalendar(){
 const token=++revision;
 try{
  const [library,saved,config]=await Promise.all([readLibrary(),maintainCalendar(),chrome.storage.local.get([TYPES,SHOW_HIDDEN,SHOW_COMPLETED,HIDDEN_TYPES,RETIRED_TYPES])]);if(token!==revision)return;
  const hiddenSlots=new Set(saved.hiddenCalendarSlots||[]);
  const visibleItems=saved.items.map(event=>({...event,hidden:Boolean(event.hidden||hiddenSlots.has(sessionHideSlot(event)))})).filter(event=>!event.hidden||config[SHOW_HIDDEN]===true);
  types=Array.isArray(config[TYPES])&&config[TYPES].length?config[TYPES].filter(t=>t&&typeof t.id==='string'&&typeof t.label==='string'&&COLORS[t.color]):DEFAULTS;
  retiredTypes=Array.isArray(config[RETIRED_TYPES])?config[RETIRED_TYPES].filter(t=>t&&typeof t.id==='string'&&typeof t.label==='string'&&COLORS[t.color]):[];
  if(!types.length)types=DEFAULTS;typeOptions();
  const hiddenTypes=new Set(Array.isArray(config[HIDDEN_TYPES])?config[HIDDEN_TYPES]:[]);
  const course=$('deadline-course'),old=course.value,pinned=library.courses.filter(c=>c.pinned);course.replaceChildren(new Option(pinned.length?'Choose a pinned course':'Pin a course to add an event',''),...pinned.map(c=>new Option(c.name.split(',')[0],c.courseKey)));if(pinned.some(c=>c.courseKey===old))course.value=old;courseDropdown.sync();
  const nextMonth=month.getFullYear()*12+month.getMonth();
  const monthChanged=renderedMonth!==null&&renderedMonth!==nextMonth;
  let outgoing=null;
  if(monthChanged){
   for(const animation of calendarGrid.getAnimations())animation.cancel();
   outgoingMonth?.remove();outgoingMonth=null;
   if(!matchMedia('(prefers-reduced-motion: reduce)').matches){
    outgoing=calendarGrid.cloneNode(true);
    outgoing.classList.add('calendar-month-outgoing');outgoing.inert=true;
    outgoing.setAttribute('aria-hidden','true');
    for(const node of outgoing.querySelectorAll('[id]'))node.removeAttribute('id');
   }
  }
  $('calendar-month').textContent=month.toLocaleDateString(undefined,{month:'long',year:'numeric'});
  const weekdays=$('calendar-weekdays');weekdays.replaceChildren(...['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(name=>{const cell=el('th',name);cell.scope='col';return cell;}));
  const body=$('calendar-days');body.replaceChildren();const first=new Date(month);first.setDate(1-((first.getDay()+6)%7));const today=dateKey(new Date());
  for(let week=0;week<6;week++){
   const row=document.createElement('tr');
   for(let day=0;day<7;day++){
    const date=new Date(first);date.setDate(first.getDate()+week*7+day);const key=dateKey(date),events=visibleItems.filter(d=>d.date===key&&(!d.completed||config[SHOW_COMPLETED]===true)),cell=el('td',''),button=el('button','','calendar-day');
    button.type='button';button.dataset.date=key;button.classList.toggle('outside-month',date.getMonth()!==month.getMonth());button.classList.toggle('today',key===today);button.setAttribute('aria-pressed',String(key===selected));if(key===today)button.setAttribute('aria-current','date');
    button.setAttribute('aria-label',dayLabel(date)+(events.length?`: ${events.map(d=>`${typeFor(d).label}: ${d.title}`).join('; ')}`:': no events'));
    button.append(el('span',String(date.getDate()),'calendar-number'));const dots=el('span','','calendar-dots');dots.setAttribute('aria-hidden','true');
    const dotEvents=events.filter(event=>!hiddenTypes.has(typeFor(event).id));
    for(const event of dotEvents.slice(0,4)){const dot=el('span','','calendar-dot');dot.style.backgroundColor=COLORS[typeFor(event).color];dots.append(dot);}if(dotEvents.length>4)dots.append(el('span',`+${dotEvents.length-4}`,'calendar-more'));
    button.append(dots);button.onclick=async()=>{
     selected=key;month=new Date(date.getFullYear(),date.getMonth(),1);
     await renderCalendar();$('calendar-days').querySelector(`[data-date="${key}"]`)?.focus({preventScroll:true});
    };cell.append(button);row.append(cell);
   }body.append(row);
  }
  positionSelection();
  if(outgoing){
   const direction=nextMonth>renderedMonth?1:-1;
   const distance=calendarGrid.offsetWidth+16;
   calendarViewport.append(outgoing);outgoingMonth=outgoing;
   const options={duration:200,easing:'ease-out'};
   calendarGrid.animate([
    {transform:`translateX(${direction*distance}px)`},
    {transform:'translateX(0)'}
   ],options);
   const exit=outgoing.animate([
    {transform:'translateX(0)'},
    {transform:`translateX(${-direction*distance}px)`}
   ],options);
   exit.finished.catch(()=>{}).finally(()=>{outgoing.remove();if(outgoingMonth===outgoing)outgoingMonth=null;});
  }
  renderedMonth=nextMonth;
  const legend=$('calendar-legend');
  // Keep each button mounted so opacity transitions survive calendar redraws.
  for(const entry of [...legend.children])if(!types.some(t=>t.id===entry.dataset.type))entry.remove();
  for(const t of types){
   const existing=[...legend.children].find(item=>item.dataset.type===t.id);
   const entry=existing||el('button','','calendar-legend-item'),dot=el('span','','calendar-dot');
   entry.disabled=false;
   entry.type='button';entry.dataset.type=t.id;
   entry.setAttribute('aria-pressed',String(!hiddenTypes.has(t.id)));
   entry.title=`${hiddenTypes.has(t.id)?'Show':'Hide'} ${t.label} dots`;
   dot.style.backgroundColor=COLORS[t.color];dot.setAttribute('aria-hidden','true');
   entry.replaceChildren(dot,document.createTextNode(t.label));
   entry.onclick=async()=>{
    entry.disabled=true;
    try{
     await navigator.locks.request(HIDDEN_TYPES,async()=>{
      const saved=(await chrome.storage.local.get(HIDDEN_TYPES))[HIDDEN_TYPES];
      const hidden=new Set(Array.isArray(saved)?saved:[]);
      if(hidden.has(t.id))hidden.delete(t.id);else hidden.add(t.id);
      await chrome.storage.local.set({[HIDDEN_TYPES]:[...hidden]});
     });
     await renderCalendar();
     [...legend.children].find(item=>item.dataset.type===t.id)?.focus();
    }catch(error){entry.disabled=false;calendarRefresh.showError(`Calendar filter could not be saved. ${error.message}`);}
   };
   if(!existing)legend.append(entry);
  }
  $('calendar-selected-date').textContent=new Date(selected+'T12:00:00').toLocaleDateString(undefined,{weekday:'long',day:'numeric',month:'long'});
  const list=$('deadline-list');list.replaceChildren();const events=visibleItems.filter(d=>d.date===selected).sort((a,b)=>Number(Boolean(a.completed))-Number(Boolean(b.completed))||(a.startTime||a.deadlineTime||a.endTime||'99:99').localeCompare(b.startTime||b.deadlineTime||b.endTime||'99:99')||a.title.localeCompare(b.title));
  if(!events.length)list.append(el('p','No events on this day.','calendar-empty'));
  for(const event of events){
   const item=el('article','','agenda-item'),done=document.createElement('input');done.type='checkbox';done.checked=Boolean(event.completed);done.setAttribute('aria-label',`${event.completed?'Reopen':'Complete'} ${event.title}`);
   done.onchange=async()=>{done.disabled=true;try{await update(items=>items.map(d=>d.id===event.id?{...d,completed:done.checked,autoCompleted:false}:d));await renderCalendar();}catch(error){done.checked=Boolean(event.completed);done.disabled=false;$('deadline-status').textContent=error.message;}};
   const info=el('div',''),title=el('h3',event.title),courseLink=el('a',library.courses.find(c=>c.courseKey===event.courseKey)?.name.split(',')[0]||'Saved course');courseLink.href=courseHref(event.courseKey,library.courses);
   info.append(title);if(event.hidden)info.append(el('small','Hidden'),el('br',''));if(event.startTime&&event.endTime)info.append(el('div',`${event.startTime}–${event.endTime}${event.endDate&&event.endDate!==event.date?' ('+event.endDate+')':''}`,'calendar-event-time'));
   if(event.source==='brightspace'){
    info.append(el('div',`${event.sourceDateKind==='closes'?'Closes':'Due'}${event.deadlineTime?' '+event.deadlineTime:' · date only'}`,'calendar-event-time'));
   }else if(isManualEvent(event)&&!event.startTime&&event.endTime){
    info.append(el('div',`Due ${event.endTime}`,'calendar-event-time'));
   }
   if(event.source!=='brightspace')info.append(el('small',`${typeFor(event).label}${event.completed?' · Completed':''}`),el('br',''));
   info.append(courseLink);
   if(event.location)info.append(el('br',''),el('span',event.location));
   if(event.source==='rooster'){
    if(event.comment)info.append(el('br',''),el('small',event.comment));
    if(event.sourceUrl?.startsWith('https://rooster.rug.nl/current?courseOffering=')){const original=el('a','View in Rooster ↗','calendar-source-link');original.href=event.sourceUrl;original.target='_blank';original.rel='noopener noreferrer';info.append(el('br',''),original);}
   }
   if(event.source==='brightspace'){
    let sourceUrl=null;
    try{const url=new URL(event.sourceUrl);if(url.origin==='https://brightspace.rug.nl'&&!url.username&&!url.password&&url.pathname.startsWith('/d2l/'))sourceUrl=url.href;}catch{}
    if(sourceUrl){const original=el('a','View in Brightspace ↗','calendar-source-link');original.href=sourceUrl;original.target='_blank';original.rel='noopener noreferrer';info.append(el('br',''),original);}
   }
   if(isManualEvent(event)&&event.detailsUrl){
    try{
     const url=eventLink(event.detailsUrl),link=el('a','View details at ↗','calendar-source-link');
     link.href=url;link.target='_blank';link.rel='noopener noreferrer';info.append(el('br',''),link);
    }catch{} // Older malformed stored links are never rendered as clickable URLs.
   }
   const edit=el('button','Edit');edit.type='button';edit.onclick=()=>{const form=$('deadline-form');form.dataset.editId=event.id;editLinkField(event);$('calendar-event-title').textContent='Edit event';$('calendar-event-dialog').showModal();if(![...course.options].some(o=>o.value===event.courseKey)){const existing=library.courses.find(c=>c.courseKey===event.courseKey);course.append(new Option((existing?.name.split(',')[0]||'Saved course')+' (unpinned)',event.courseKey));}course.value=event.courseKey;courseDropdown.sync();$('deadline-title').value=event.title;$('deadline-location').value=event.location||'';$('deadline-date').value=event.date;eventDatePicker.sync();$('deadline-start').value=event.startTime||'';$('deadline-end').value=event.endTime||'';$('deadline-status').textContent='';const eventType=typeFor(event);if(![...$('deadline-type').options].some(option=>option.value===eventType.id))$('deadline-type').append(new Option(eventType.label+' (removed)',eventType.id));$('deadline-type').value=eventType.id;eventTypeDropdown.sync();$('deadline-cancel').hidden=false;$('deadline-title').focus();};
   const slot=sessionHideSlot(event),allHidden=Boolean(slot&&hiddenSlots.has(slot));
   const hide=el('button',isSession(event)?(event.hidden&&!allHidden?'Unhide this week':'Hide this week'):(event.hidden?'Unhide':'Hide'));hide.type='button';
   hide.setAttribute('aria-label',`${hide.textContent}: ${event.title}`);
   const hideAll=slot?el('button',allHidden?'Unhide all weeks':'Hide all weeks'):null;
   if(hideAll){hideAll.type='button';hideAll.title='Same course, session/group, weekday and time across all weeks';hideAll.setAttribute('aria-label',`${hideAll.textContent}: ${event.title}, ${event.startTime}–${event.endTime}`);}
   hide.disabled=allHidden;
   const changeVisibility=async allWeeks=>{
    hide.disabled=true;if(hideAll)hideAll.disabled=true;
    try{
     if(allWeeks){
      await navigator.locks.request(DEADLINES,async()=>{
       const saved=await data(),slots=new Set(saved.hiddenCalendarSlots||[]);
       if(allHidden)slots.delete(slot);else slots.add(slot);
       await chrome.storage.local.set({[DEADLINES]:{...saved,hiddenCalendarSlots:[...slots]}});
      });
     }else await update(items=>items.map(d=>d.id===event.id?{...d,hidden:!event.hidden}:d));
     await renderCalendar();($('calendar-days').querySelector(`[data-date="${selected}"]`)||$('calendar-add-event')).focus();
    }catch(error){hide.disabled=allHidden;if(hideAll)hideAll.disabled=false;await alertDialog({title:'Couldn’t save event visibility',message:error.message||'Please try again.'});}
   };
   hide.onclick=()=>changeVisibility(false);if(hideAll)hideAll.onclick=()=>changeVisibility(true);
   const remove=el('button','Delete');remove.type='button';remove.setAttribute('aria-label',`Delete ${event.title}`);
   remove.onclick=async()=>{
    if(!await confirmDialog({title:'Delete event?',message:`“${event.title}” will be removed from your calendar.`}))return;
    if(!remove.isConnected)return;
    edit.disabled=remove.disabled=done.disabled=true;
    try{await update(items=>items.filter(d=>d.id!==event.id));await renderCalendar();($('calendar-days').querySelector(`[data-date="${selected}"]`)||$('calendar-add-event')).focus();}
    catch(error){edit.disabled=remove.disabled=done.disabled=false;await alertDialog({title:'Couldn’t delete event',message:error.message||'Please try again.'});}
   };
   const actions=el('span','','calendar-event-actions');actions.append(edit,hide);if(hideAll)actions.append(hideAll);actions.append(remove);
   item.append(done,info,actions);list.append(item);
  }
 }catch(error){$('deadline-status').textContent=error.message;}
}
$('calendar-previous').onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()-1,1);selected=dateKey(month);renderCalendar();};
$('calendar-next').onclick=()=>{month=new Date(month.getFullYear(),month.getMonth()+1,1);selected=dateKey(month);renderCalendar();};
$('calendar-today').onclick=()=>{selected=dateKey(new Date());month=new Date(new Date().getFullYear(),new Date().getMonth(),1);renderCalendar();};
const calendarRefresh=bindPanelRefresh({button:$('calendar-import'),status:$('calendar-import-status'),successDuration:10000,refresh:async()=>{
 const allowed=await requestCalendarAccess();if(!allowed)throw Error('Calendar access was not granted. Existing events were kept.');
 const messages=[];let hasErrors=false;
 try{const result=await importPinnedDeadlines();hasErrors ||= result.errors.length>0;messages.push(result.message||`Brightspace: ${result.added} added · ${result.updated} updated · ${result.unchanged} already imported. ${result.courses} course(s) fetched. ${result.errors.join(' ')}`);}catch(error){hasErrors=true;messages.push(`Brightspace: ${error.message} Saved deadlines were kept.`);}
 try{const result=await importPinnedTimetables();hasErrors ||= result.errors.length>0;messages.push(`Rooster: ${result.added} added · ${result.updated} updated · ${result.removed} removed. ${result.courses} course(s) fetched. ${result.errors.join(' ')}`);}catch(error){hasErrors=true;messages.push(`Rooster: ${error.message} Saved sessions were kept.`);}
 await renderCalendar();return {message:messages.join(' '),hasErrors};
}});
$('deadline-form').onsubmit=async event=>{
 event.preventDefault();const title=$('deadline-title').value.trim(),date=$('deadline-date').value,courseKey=$('deadline-course').value,type=$('deadline-type').value,startTime=$('deadline-start').value,endTime=$('deadline-end').value,location=$('deadline-location').value.trim();
 if(!title||!/^\d{4}-\d{2}-\d{2}$/.test(date)||!/^\d+$/.test(courseKey)||!types.some(t=>t.id===type)&&!($('deadline-form').dataset.editId&&retiredTypes.some(t=>t.id===type)))return;
 const timePattern=/^([01]\d|2[0-3]):[0-5]\d$/;
 if([startTime,endTime].some(time=>time&&!timePattern.test(time))){
  $('deadline-status').textContent='Enter times in 24-hour HH:MM format.';return;
 }
 if(startTime&&(!endTime||endTime<=startTime)){
  $('deadline-status').textContent='Enter an end time later than the start time on the same day.';return;
 }
 const button=event.submitter;button.disabled=true;
 try{const id=$('deadline-form').dataset.editId;await navigator.locks.request(DEADLINES,async()=>{
  const saved=await data(),original=saved.items.find(d=>d.id===id);
  if(id&&!original)throw Error('This event no longer exists. Reopen the calendar and try again.');
  const manual=!original||isManualEvent(original);
  if(!manual&&!startTime&&endTime)throw Error('Enter a start time, or leave both times blank.');
  const detailsUrl=manual?eventLink($('deadline-link').value.trim()):'';
  const slot=original?sessionSlot(original):null,rename=Boolean(original&&original.title!==title);
  const slotTitles={...saved.calendarSlotTitles};
  if(rename&&slot)slotTitles[slot]=title;
  const items=id?saved.items.map(d=>{
   let next=d;
   if(rename&&slot&&sessionSlot(d)===slot){next={...d,title};delete next.customTitle;}
   if(d.id===id)next={...next,...(rename&&!slot&&['rooster','brightspace'].includes(d.source)?{customTitle:title}:{}),...(location!==(d.location||'')&&['rooster','brightspace'].includes(d.source)?{customLocation:location}:{}),courseKey,title,date,type,startTime,endTime,location,...(manual?{detailsUrl}:{})};
   return next;
  }):saved.items.some(d=>d.courseKey===courseKey&&d.title===title&&d.date===date&&(d.type||'assignment')===type&&(d.startTime||'')===startTime&&(d.endTime||'')===endTime&&(d.location||'')===location&&(d.detailsUrl||'')===detailsUrl&&!d.completed)?saved.items:[...saved.items,{id:crypto.randomUUID(),courseKey,title,date,type,startTime,endTime,location,detailsUrl,completed:false}];
  await chrome.storage.local.set({[DEADLINES]:{...saved,items,calendarSlotTitles:slotTitles}});
 });selected=date;const d=new Date(date+'T12:00:00');month=new Date(d.getFullYear(),d.getMonth(),1);$('deadline-form').reset();delete $('deadline-form').dataset.editId;$('deadline-cancel').hidden=false;$('deadline-status').textContent='';await renderCalendar();closeEventForm();}catch(error){$('deadline-status').textContent=error.message;}finally{button.disabled=false;}
};
function openEventForm(date){
 const form=$('deadline-form');form.reset();delete form.dataset.editId;editLinkField(null);typeOptions();
 for(const option of [...$('deadline-course').options])if(option.textContent.endsWith(' (unpinned)'))option.remove();
 $('deadline-date').value=date;eventDatePicker.sync();$('deadline-cancel').hidden=false;$('deadline-status').textContent='';
 $('deadline-type').value=(types.find(t=>t.id==='assignment')||types[0]).id;eventTypeDropdown.sync();
 $('calendar-event-title').textContent='Add event';$('calendar-event-dialog').showModal();courseDropdown.sync();courseDropdown.focus();
}
function closeEventForm(){
 $('calendar-event-dialog').close();
 ($('calendar-days').querySelector(`[data-date="${selected}"]`)||$('calendar-add-event')).focus();
}
$('calendar-add-event').onclick=()=>openEventForm(selected);
$('calendar-event-close').onclick=closeEventForm;
$('deadline-cancel').onclick=closeEventForm;
const colorDropdowns=[];
function updateTypeDeleteButtons(){
 const rows=[...$('calendar-type-rows').children];
 for(const row of rows){const remove=row.querySelector('.calendar-type-delete');if(remove){remove.disabled=rows.length<=1;remove.title=rows.length<=1?'Keep at least one event type':'Delete event type';}}
}
function settingsRow(type){
 const row=el('div','','calendar-type-row'),name=document.createElement('input'),color=document.createElement('select');row.dataset.type=type.id;
 name.value=type.label;name.required=true;name.maxLength=50;name.setAttribute('aria-label','Event type name');
 for(const value of Object.keys(COLORS))color.append(new Option(value==='lightBlue'?'Light blue':value[0].toUpperCase()+value.slice(1),value));color.value=type.color;color.setAttribute('aria-label',`Color for ${type.label}`);row.append(name,color);
 const dropdown=customSelect(color,`Color for ${type.label}`,$('calendar-settings-dialog'));dropdown.menu.classList.add('calendar-color-menu');dropdown.menu.dataset.maxHeight='320';colorDropdowns.push(dropdown);
 const remove=el('button','','calendar-type-delete');remove.type='button';remove.setAttribute('aria-label',`Delete ${type.label} event type`);remove.title='Delete event type';
 remove.innerHTML='<svg aria-hidden="true" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3 6h18M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2M5 6l1 14h12l1-14M10 10v6M14 10v6"/></svg>';
 name.addEventListener('input',()=>remove.setAttribute('aria-label',`Delete ${name.value||'unnamed'} event type`));
 remove.onclick=()=>{if($('calendar-type-rows').children.length<=1)return;const focusRow=row.nextElementSibling||row.previousElementSibling;dropdown.destroy();colorDropdowns.splice(colorDropdowns.indexOf(dropdown),1);row.remove();updateTypeDeleteButtons();focusRow?.querySelector('input').focus();};
 row.append(remove);return row;
}
$('calendar-type-add').onclick=()=>{const row=settingsRow({id:crypto.randomUUID(),label:'New event type',color:'blue'});$('calendar-type-rows').append(row);updateTypeDeleteButtons();row.querySelector('input').focus();};
bindPanelSettings({button:$('calendar-settings'),dialog:$('calendar-settings-dialog'),close:$('calendar-settings-close'),form:$('calendar-settings-form'),status:$('calendar-settings-status'),showError:calendarRefresh.showError,
 prepare:async()=>{
  const config=await chrome.storage.local.get([SHOW_HIDDEN,SHOW_COMPLETED]);$('calendar-show-hidden').checked=config[SHOW_HIDDEN]===true;$('calendar-show-completed').checked=config[SHOW_COMPLETED]===true;
  for(const dropdown of colorDropdowns)dropdown.destroy();colorDropdowns.length=0;
  $('calendar-type-rows').replaceChildren(...types.map(settingsRow));updateTypeDeleteButtons();
 },
 save:async()=>{
  const next=[...$('calendar-type-rows').children].map(row=>({id:row.dataset.type,label:row.querySelector('input').value.trim(),color:row.querySelector('select').value}));
  if(!next.length)throw Error('Keep at least one event type.');
  if(next.some(t=>!t.label)||new Set(next.map(t=>t.label.toLowerCase())).size!==next.length)throw Error('Give each event type a different, nonempty name.');
  const removed=types.filter(type=>!next.some(item=>item.id===type.id));
  const retired=[...retiredTypes.filter(type=>!next.some(item=>item.id===type.id)&&!removed.some(item=>item.id===type.id)),...removed];
  await chrome.storage.local.set({[RETIRED_TYPES]:retired,[TYPES]:next,[SHOW_HIDDEN]:$('calendar-show-hidden').checked,[SHOW_COMPLETED]:$('calendar-show-completed').checked});
 },onSaved:renderCalendar
});

// Keep end-time completion and retention current while the calendar is open.
setInterval(()=>{if(!document.hidden&&!$('calendar-event-dialog').open&&!$('calendar-settings-dialog').open)renderCalendar();},60000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)renderCalendar();});

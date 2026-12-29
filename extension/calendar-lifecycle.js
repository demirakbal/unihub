const STORE='uniHubDeadlinesV1';
export const isSession=event=>['lecture','tutorial','practical'].includes(event.type);
function localNow(now,timeZone='Europe/Amsterdam'){
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(now).map(p=>[p.type,p.value]));
 return {date:`${p.year}-${p.month}-${p.day}`,time:`${p.hour}:${p.minute}`};
}
export function retentionCutoff(now=new Date()){
 const {date}=localNow(now),[year,month,day]=date.split('-').map(Number);
 const previous=new Date(Date.UTC(year,month-2,1));
 const lastDay=new Date(Date.UTC(previous.getUTCFullYear(),previous.getUTCMonth()+1,0)).getUTCDate();
 return `${previous.getUTCFullYear()}-${String(previous.getUTCMonth()+1).padStart(2,'0')}-${String(Math.min(day,lastDay)).padStart(2,'0')}`;
}
export function isRetained(event,cutoff=retentionCutoff()){
 return typeof event.date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(event.date)||event.date>cutoff;
}
export function sessionSlot(event){
 if(!isSession(event)||!/^\d{4}-\d{2}-\d{2}$/.test(event.date)||!event.startTime||!event.endTime)return null;
 const weekday=new Date(event.date+'T12:00:00Z').getUTCDay();
 return JSON.stringify([event.source||'manual',event.courseKey,event.type,event.roosterGroupKey||'',weekday,event.startTime,event.endTime]);
}
export function sessionHideSlot(event){
 const slot=sessionSlot(event);
 if(!slot||event.source!=='rooster')return slot;
 const room=(event.sourceLocation??event.location??'').trim().toLowerCase();
 return JSON.stringify([...JSON.parse(slot),room]);
}
export function applyLifecycle(saved,now=new Date()){
 if(saved.version!==1||!Array.isArray(saved.items))throw Error('Saved calendar data needs a newer Uni Hub version.');
 const cutoff=retentionCutoff(now),slots=new Set(saved.hiddenCalendarSlots||[]),legacy=new Set(saved.hiddenRoosterGroups||[]);
 const slotTitles={...saved.calendarSlotTitles};
 // Carry existing individual session renames into the corresponding weekly slot.
 for(const event of saved.items){const slot=sessionSlot(event);if(slot&&event.customTitle&&!Object.hasOwn(slotTitles,slot))slotTitles[slot]=event.customTitle;}
 // Preserve earlier group hiding as weekday/time rules, before discarding old events.
 const migratedSlots=new Set();
 for(const event of saved.items){
  const slot=sessionSlot(event),hideSlot=sessionHideSlot(event);
  if(!hideSlot)continue;
  if(legacy.has(event.roosterGroupKey)||slots.has(slot))slots.add(hideSlot);
  if(slot!==hideSlot)migratedSlots.add(slot);
 }
 for(const slot of migratedSlots)slots.delete(slot);
 const items=saved.items.filter(event=>isRetained(event,cutoff)).map(event=>{
  const slot=sessionSlot(event);
  if(slot&&typeof slotTitles[slot]==='string'){
   event={...event,title:slotTitles[slot]};delete event.customTitle;
  }
  if(event.endTime&&!event.startTime&&(!event.source||event.source==='manual')){
   return event.autoCompleted?{...event,completed:false,autoCompleted:false}:event;
  }
  if(!isSession(event)||!event.endTime)return event;
  const current=localNow(now,event.sourceTimeZone||'Europe/Amsterdam');
  const ended=`${event.endDate||event.date}T${event.endTime}`<=`${current.date}T${current.time}`;
  if(ended&&!event.completed)return {...event,completed:true,autoCompleted:true};
  if(!ended&&event.autoCompleted)return {...event,completed:false,autoCompleted:false};
  return event;
 });
 const next={...saved,items,hiddenCalendarSlots:[...slots],calendarSlotTitles:slotTitles};delete next.hiddenRoosterGroups;
 return next;
}
export async function maintainCalendar(){
 return navigator.locks.request(STORE,async()=>{
  const saved=(await chrome.storage.local.get(STORE))[STORE]||{version:1,items:[]};
  const next=applyLifecycle(saved);
  if(JSON.stringify(saved)!==JSON.stringify(next))await chrome.storage.local.set({[STORE]:next});
  return next;
 });
}

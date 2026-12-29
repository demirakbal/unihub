import {applyLifecycle,isRetained} from './calendar-lifecycle.js';
import {readLibrary} from './library.js';
const ORIGIN='https://brightspace.rug.nl',PERMISSION=ORIGIN+'/*',STORE='uniHubDeadlinesV1';
const VALID_ID=/^[1-9][0-9]{0,17}$/;
async function json(path){
 const url=new URL(path,ORIGIN);if(url.origin!==ORIGIN||url.username||url.password||url.hash)throw Error('Brightspace returned an invalid calendar link.');
 const response=await fetch(url.href,{credentials:'include',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)});
 if(!response.ok){const error=Error(response.status===429?'Brightspace is rate limiting requests. Try again later.':[401,403].includes(response.status)?'Open Brightspace and sign in; your account may not permit calendar access.':`Brightspace calendar request failed (${response.status}).`);error.status=response.status;throw error;}
 if(!(response.headers.get('content-type')||'').includes('json'))throw Error('Brightspace returned a sign-in page. Open Brightspace and sign in first.');
 const reader=response.body.getReader(),chunks=[];let size=0;
 for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>5*1024*1024){await reader.cancel();throw Error('Brightspace returned too much calendar data.');}chunks.push(value);}
 const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}return JSON.parse(new TextDecoder().decode(bytes));
}
async function apiVersion(){
 try{const info=await json('/d2l/api/le/versions/');const versions=info.SupportedVersions?.filter(v=>/^1\.\d+$/.test(v)&&Number(v.slice(2))>=82&&Number(v.slice(2))<=94).sort((a,b)=>Number(b.slice(2))-Number(a.slice(2)));return versions?.[0]||'1.82';}
 catch(error){if(error.status===429)throw error;return '1.82';}
}
async function events(courseKey,kind,version,dateRange){
 const base=`/d2l/api/le/${version}/${courseKey}/calendar/events/myEvents/`;
 const query=new URLSearchParams({eventType:String(kind),...dateRange});
 let next=base+'?'+query;const seen=new Set(),items=[];
 while(next){
  const url=new URL(next,ORIGIN);
  if(url.origin!==ORIGIN||url.pathname!==base||url.searchParams.get('eventType')!==String(kind))throw Error('Brightspace returned an unexpected calendar page.');
  for(const [key,value] of Object.entries(dateRange))url.searchParams.set(key,value);
  if(seen.has(url.href))throw Error('Brightspace returned an unexpected calendar page.');
  if(seen.size>=100)throw Error('The calendar has too many pages to finish safely.');seen.add(url.href);
  const page=await json(url.href);if(!Array.isArray(page.Objects)||!(page.Next===null||typeof page.Next==='string'))throw Error('Brightspace returned an unsupported calendar format.');
  items.push(...page.Objects);if(items.length>10000)throw Error('This course has too many calendar events.');next=page.Next;
 }
 return items;
}
function localDeadline(event,timeZone){
 if(event.IsAllDayEvent){
  const date=String(event.StartDay||'').slice(0,10);if(!/^\d{4}-\d{2}-\d{2}$/.test(date))throw Error(`“${event.Title}” has no exact calendar date.`);
  return {date,deadlineTime:'',sourceDeadlineAt:event.StartDay,sourceAllDay:true};
 }
 const stamp=event.StartDateTime||event.EndDateTime;
 if(typeof stamp!=='string'||!/(Z|[+-]\d\d:\d\d)$/.test(stamp)||!Number.isFinite(Date.parse(stamp)))throw Error(`“${event.Title}” has no reliable deadline timestamp.`);
 const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).formatToParts(new Date(stamp)).map(p=>[p.type,p.value]));
 return {date:`${parts.year}-${parts.month}-${parts.day}`,deadlineTime:`${parts.hour}:${parts.minute}`,sourceDeadlineAt:stamp,sourceAllDay:false};
}
const entityKey=e=>e.AssociatedEntity?.AssociatedEntityId&&e.AssociatedEntity?.AssociatedEntityType?`${e.AssociatedEntity.AssociatedEntityType}:${e.AssociatedEntity.AssociatedEntityId}`:null;
function normalize(event,courseKey,kind,timeZone,starts){
 if(!VALID_ID.test(String(event.CalendarEventId))||String(event.OrgUnitId)!==courseKey||typeof event.Title!=='string'||!event.Title.trim())throw Error('Brightspace returned an invalid course event.');
 if(event.IsRecurring)throw Error(`“${event.Title}” is recurring. It needs occurrence-aware import; existing events were kept.`);
 let sourceUrl=`${ORIGIN}/d2l/home/${courseKey}`;
 // Prefer the linked activity (including any group parameter) over its calendar entry.
 for(const candidate of [event.AssociatedEntity?.Link,event.CalendarEventViewUrl]){
  if(typeof candidate!=='string'||!candidate.trim())continue;
  try{const url=new URL(candidate,ORIGIN);if(url.origin===ORIGIN&&!url.username&&!url.password&&url.pathname.startsWith('/d2l/')){sourceUrl=url.href;break;}}catch{}
 }
 const when=localDeadline(event,timeZone),start=starts.get(entityKey(event));
 return {courseKey,title:event.Title.trim().slice(0,500),...when,type:kind===6?'assignment':'submission',startTime:'',endTime:'',source:'brightspace',sourceKey:`brightspace:${courseKey}:calendar:${event.CalendarEventId}:${kind}`,sourceEventId:String(event.CalendarEventId),sourceDateKind:kind===6?'due':'closes',sourceUrl,sourceTimeZone:timeZone,sourceStartDateTime:event.StartDateTime||null,sourceEndDateTime:event.EndDateTime||null,sourceAvailabilityStart:start?.StartDateTime||start?.StartDay||null};
}
export function requestBrightspaceAccess(){return chrome.permissions.request({origins:[PERMISSION]});}
export async function importPinnedDeadlines({onProgress=()=>{}}={}){
 return navigator.locks.request('uniHubBrightspaceDeadlineImport',async()=>{
  const courses=(await readLibrary()).courses.filter(c=>c.pinned&&VALID_ID.test(c.courseKey));
  if(!courses.length)return {added:0,updated:0,unchanged:0,courses:0,errors:[],message:'Pin a course first.'};
  const version=await apiVersion(),timeZone=Intl.DateTimeFormat().resolvedOptions().timeZone,incoming=[],errors=[];let importedCourses=0;
  // Use one September-to-September academic-year window for the entire import.
  const now=new Date(),year=now.getFullYear()-(now.getMonth()<8?1:0);
  const dateRange={startDateTime:new Date(Date.UTC(year,8,1)).toISOString(),endDateTime:new Date(Date.UTC(year+1,8,1)).toISOString()};
  for(const course of courses){
   onProgress(`Fetching deadlines: ${course.name.split(',')[0]}…`);
   try{
    const due=await events(course.courseKey,6,version,dateRange),ends=await events(course.courseKey,3,version,dateRange),starts=await events(course.courseKey,2,version,dateRange);
    const startMap=new Map(starts.filter(e=>String(e.OrgUnitId)===course.courseKey).map(e=>[entityKey(e),e]).filter(([key])=>key));
    const normalized=[...due.map(e=>normalize(e,course.courseKey,6,timeZone,startMap)),...ends.map(e=>normalize(e,course.courseKey,3,timeZone,startMap))];
    incoming.push(...normalized.filter(event=>isRetained(event)));importedCourses++;
   }catch(error){errors.push(`${course.name.split(',')[0]}: ${error.message}`);if(error.status===429)break;}
  }
  let added=0,updated=0,unchanged=0;
  await navigator.locks.request(STORE,async()=>{
   const data=applyLifecycle((await chrome.storage.local.get(STORE))[STORE]||{version:1,items:[]});if(data.version!==1||!Array.isArray(data.items))throw Error('Saved calendar data needs a newer version. Existing events were not changed.');
   const map=new Map(data.items.filter(e=>e.source==='brightspace'&&e.sourceKey).map(e=>[e.sourceKey,e])),items=[...data.items];
   for(const entry of incoming){
    const previous=map.get(entry.sourceKey);
    const refreshed={...entry,sourceTitle:entry.title,title:previous?.customTitle??entry.title};
    if(previous){
     const changed=['title','date','deadlineTime','sourceDeadlineAt','sourceAvailabilityStart','sourceUrl'].some(k=>previous[k]!==refreshed[k]);
     const next={...previous,...refreshed,type:previous.type||entry.type,startTime:previous.startTime||'',endTime:previous.endTime||'',lastImportedAt:new Date().toISOString()};
     const index=items.findIndex(e=>e.id===previous.id);items[index]=next;map.set(entry.sourceKey,next);if(changed)updated++;else unchanged++;
    }else{const next={...refreshed,id:crypto.randomUUID(),completed:false,lastImportedAt:new Date().toISOString()};items.push(next);map.set(entry.sourceKey,next);added++;}
   }
   await chrome.storage.local.set({[STORE]:applyLifecycle({...data,items})});
  });
  return {added,updated,unchanged,courses:importedCourses,requestedCourses:courses.length,errors};
 });
}

import {applyLifecycle,isRetained,sessionSlot} from './calendar-lifecycle.js';
import {readLibrary} from './library.js';
const ORIGIN='https://rooster.rug.nl',STORE='uniHubDeadlinesV1';
const ID=/^[1-9][0-9]{0,17}$/;
const nameKey=value=>String(value||'').normalize('NFKC').toLowerCase().replace(/\s+/g,' ').trim();
export function requestCalendarAccess(){
 const origins=['https://brightspace.rug.nl/*',ORIGIN+'/*'];
 const manifest=chrome.runtime.getManifest();
 const declared=[...(manifest.optional_host_permissions||[]),...(manifest.host_permissions||[])];
 if(origins.some(origin=>!declared.includes(origin)))throw Error('Reload the Uni Hub extension in your browser’s extensions manager, then close and reopen Uni Hub. The loaded extension does not yet include Rooster access.');
 return chrome.permissions.request({origins});
}
async function openRoosterTab(){
 const tab=await chrome.tabs.create({url:ORIGIN+'/current',active:false});
 try{
  await new Promise((resolve,reject)=>{
   const finish=error=>{clearTimeout(timer);chrome.tabs.onUpdated.removeListener(onUpdated);error?reject(error):resolve();};
   const onUpdated=(id,change)=>{if(id===tab.id&&change.status==='complete')finish();};
   const timer=setTimeout(()=>finish(Error('Rooster took too long to open. Saved sessions were kept.')),30000);
   chrome.tabs.onUpdated.addListener(onUpdated);
   chrome.tabs.get(tab.id).then(current=>{if(current.status==='complete')finish();},finish);
  });
  return tab.id;
 }catch(error){await chrome.tabs.remove(tab.id).catch(()=>{});throw error;}
}
async function request(tabId,path,body){
 const results=await chrome.scripting.executeScript({target:{tabId},func:async(path,body)=>{
  if(location.origin!=='https://rooster.rug.nl'||!/^\/maat\/api\/\d{4}-\d{4}\/(course-offerings\/search|schedule\/generate)$/.test(path))return {error:'Rooster is not open at the expected site.'};
  try{
   const response=await fetch(path,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body),credentials:'omit',cache:'no-store',redirect:'error',signal:AbortSignal.timeout(30000)});
   if(!response.ok)return {error:`Rooster request failed (${response.status}). Saved sessions were kept.`};
   if(!(response.headers.get('content-type')||'').includes('json'))return {error:'Rooster returned an unsupported response. Saved sessions were kept.'};
   const reader=response.body.getReader(),chunks=[];let size=0;
   for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>10*1024*1024){await reader.cancel();return {error:'Rooster returned too much data. Saved sessions were kept.'};}chunks.push(value);}
   const bytes=new Uint8Array(size);let offset=0;for(const chunk of chunks){bytes.set(chunk,offset);offset+=chunk.length;}
   return {data:JSON.parse(new TextDecoder().decode(bytes))};
  }catch(error){return {error:`Rooster could not be fetched: ${error.message}. Saved sessions were kept.`};}
 },args:[path,body]});
 const result=results[0]?.result;
 if(!result||result.error)throw Error(result?.error||'Rooster returned no timetable response. Saved sessions were kept.');
 return result.data;
}
async function matchCourse(tabId,course,year){
 const title=course.name.split(',')[0].trim(),term=title.match(/\[([^\]]+)\]\s*$/)?.[1];
 const name=title.replace(/\s*\[[^\]]+\]\s*$/,'').trim();
 const page=await request(tabId,`/maat/api/${year}/course-offerings/search`,{searchText:name,academicYear:year,limit:20});
 if(!Array.isArray(page.results))throw Error('Rooster course search returned an unsupported response.');
 const matches=page.results.filter(c=>[c.displayNameEn,c.displayNameNl].some(n=>nameKey(n)===nameKey(name))&&(!term||nameKey(c.term)===nameKey(term)));
 if(matches.length!==1||typeof matches[0].code!=='string'||!new RegExp(`^[A-Za-z0-9_-]+\\.${year}\\.[A-Za-z0-9_-]+$`).test(matches[0].code))throw Error(matches.length>1?'More than one Rooster course matches; saved sessions were kept.':'No exact Rooster course match; saved sessions were kept.');
 return matches[0];
}
function clock(parts){
 if(!Array.isArray(parts)||parts.length<5||!parts.every(Number.isInteger))throw Error('Rooster returned an invalid session time.');
 const [year,month,day,hour,minute]=parts;
 const date=new Date(Date.UTC(year,month-1,day,hour,minute));
 if(year<2000||year>2200||date.getUTCFullYear()!==year||date.getUTCMonth()!==month-1||date.getUTCDate()!==day||hour<0||hour>23||minute<0||minute>59)throw Error('Rooster returned an invalid session time.');
 const pad=n=>String(n).padStart(2,'0');
 // Rooster's arrays are local timetable wall times, not UTC instants.
 return {date:`${year}-${pad(month)}-${pad(day)}`,time:`${pad(hour)}:${pad(minute)}`};
}
function normalize(session,course,offering,year){
 if(!ID.test(String(session.id))||!Array.isArray(session.courseOfferings)||!session.courseOfferings.some(c=>c.code===offering.code)||!Array.isArray(session.rooms))throw Error('Rooster returned an invalid course session.');
 const start=clock(session.start),end=clock(session.end);
 if(`${end.date}T${end.time}`<=`${start.date}T${start.time}`)throw Error('Rooster returned an invalid session duration.');
 const activity=String(session.activityType?.displayNameEn||session.activityType?.displayNameNl||'Session');
 const type=/practical|practicum/i.test(activity)?'practical':/tutorial|werkcollege/i.test(activity)?'tutorial':/exam|resit|tentamen|toets|herkansing/i.test(activity)?'exam':/lecture|hoorcollege/i.test(activity)?'lecture':/project/i.test(activity)?'project':'lecture';
 const description=String(session.description||'').trim();
 const group=description.match(/\bgr(?:oup|oep)?\.?\s*(\d+[a-z]?|[a-z])\b/i);
 const groupNumber=group?group[1].toLowerCase().replace(/^0+(?=\d)/,''):null;
 // Ungrouped practical/tutorial series still share their exact description across weeks.
 const series=groupNumber?`group:${groupNumber}`:description?`series:${nameKey(description)}`:null;
 const groupKey=['practical','tutorial'].includes(type)&&series?`rooster:${year}:${course.courseKey}:${type}:${series}`:null;
 return {courseKey:course.courseKey,source:'rooster',sourceKey:`rooster:${year}:${course.courseKey}:${session.id}`,sourceEventId:String(session.id),roosterYear:year,roosterOffering:offering.code,roosterGroupKey:groupKey,roosterGroupLabel:groupKey?`${offering.displayNameEn||offering.displayNameNl} · ${activity} · ${groupNumber?'group '+groupNumber:description}`:null,title:[activity,description].filter(Boolean).join(' · ').slice(0,500),date:start.date,startTime:start.time,endTime:end.time,endDate:end.date,deadlineTime:'',type,location:session.rooms.map(r=>[r.code,r.displayNameEn||r.displayNameNl].filter(Boolean).join(' ')).join(', ').slice(0,1000),comment:String(session.comment||'').slice(0,2000),sourceTimeZone:'Europe/Amsterdam',sourceUrl:`${ORIGIN}/current?courseOffering=${encodeURIComponent(offering.code)}`};
}
async function reconcile(course,year,incoming){
 return navigator.locks.request(STORE,async()=>{
  const saved=applyLifecycle((await chrome.storage.local.get(STORE))[STORE]||{version:1,items:[]});
  incoming=incoming.filter(event=>isRetained(event));
  if(saved.version!==1||!Array.isArray(saved.items))throw Error('Saved calendar data needs a newer Uni Hub version.');
  const belongs=e=>e.source==='rooster'&&e.courseKey===course.courseKey&&e.roosterYear===year;
  const previous=new Map(saved.items.filter(belongs).map(e=>[e.sourceKey,e]));
  const keys=new Set(incoming.map(e=>e.sourceKey));
  const removed=saved.items.filter(e=>belongs(e)&&!keys.has(e.sourceKey)).length;
  let added=0,updated=0;
  const merged=incoming.map(entry=>{
   const old=previous.get(entry.sourceKey);
   const refreshed={...entry,sourceTitle:entry.title,sourceLocation:entry.location,title:old?.customTitle??entry.title,location:old?.customLocation??entry.location,type:old?.type||entry.type};
   const slot=sessionSlot(refreshed),slotTitle=saved.calendarSlotTitles?.[slot];
   if(typeof slotTitle==='string')refreshed.title=slotTitle;
   if(!old)added++;
   else if(Object.keys(refreshed).some(k=>JSON.stringify(refreshed[k])!==JSON.stringify(old[k])))updated++;
   return {...old,...refreshed,id:old?.id||crypto.randomUUID(),completed:old?.completed||false,hidden:old?.hidden||false,type:old?.type||entry.type,lastImportedAt:new Date().toISOString()};
  });
  await chrome.storage.local.set({[STORE]:applyLifecycle({...saved,items:[...saved.items.filter(e=>!belongs(e)),...merged]})});
  return {added,updated,removed};
 });
}
export async function importPinnedTimetables({onProgress=()=>{}}={}){
 return navigator.locks.request('uniHubRoosterImport',async()=>{
  const now=new Date(),firstYear=now.getFullYear()-(now.getMonth()<8?1:0),year=`${firstYear}-${firstYear+1}`;
  const courses=(await readLibrary()).courses.filter(c=>c.pinned&&ID.test(c.courseKey));
  const result={added:0,updated:0,removed:0,courses:0,errors:[]};
  if(!courses.length)return result;
  const tabId=await openRoosterTab();
  try{
  for(const course of courses){
   onProgress(`Fetching timetable: ${course.name.split(',')[0]}…`);
   try{
    const offering=await matchCourse(tabId,course,year);
    const page=await request(tabId,`/maat/api/${year}/schedule/generate`,{objects:[],courseOfferings:[{code:offering.code}]});
    if(!Array.isArray(page.results)||page.results.length>10000||!Array.isArray(page.notFoundObjects)||page.notFoundObjects.length||page.hasMore===true||page.next)throw Error('Rooster returned an incomplete timetable. Saved sessions were kept.');
    const incoming=page.results.filter(s=>String(s.status||'').toUpperCase()!=='CANCELLED'&&s.cancelled!==true).map(s=>normalize(s,course,offering,year));
    if(new Set(incoming.map(e=>e.sourceKey)).size!==incoming.length)throw Error('Rooster returned duplicate sessions. Saved sessions were kept.');
    const changes=await reconcile(course,year,incoming);
    for(const key of ['added','updated','removed'])result[key]+=changes[key];result.courses++;
   }catch(error){result.errors.push(`${course.name.split(',')[0]}: ${error.message}`);}
  }
  return result;
  }finally{await chrome.tabs.remove(tabId).catch(()=>{});}
 });
}

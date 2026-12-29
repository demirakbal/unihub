import {buildPlan} from './brain-version.js';
import {brainClient,brainModel} from './brain-client.js';
import {getBrainRecord,putBrainRecord,brainHash} from './brain-state.js';
import {courseBrainItems} from './desktop-brain.js';
import {brainContents,brainContentsText} from './brain-inventory.js';
import {materialInventory} from './brain-coordinator.js';
import {localOriginalReader} from './brain-local-read.js';
import {openVisualSession} from './visual-source.js';
import {indexBrain} from './tutor-brain.js';
import {courseOutline} from './course-outline.js';
import {focusCourse} from './brain-focus.js';

export const CORE_LIMIT=20*60*1000;
export function coreSnapshot(courseKey,inventory,result){
 const {entries,gaps,stats}=result;
 const exam=entries.filter(e=>e.assessment!=='none');
 const unavailable=[...gaps];
 if(inventory.length&&!entries.length)unavailable.push({title:'Topic map',reason:'No supported topics'});
 if(inventory.length&&!exam.some(e=>['scope','past'].includes(e.assessment)))unavailable.push({title:'Exam map',reason:'Add a syllabus with exam scope or a past exam. Practice alone cannot establish exam coverage.'});
 const outline=courseOutline(inventory,entries,stats);
 return {id:crypto.randomUUID(),courseKey,mode:'focused',status:unavailable.length?'partial':'complete',sources:inventory,stats,unavailable,
  ...outline,createdAt:new Date().toISOString()};
}

export async function buildBrain(courseKey,selected,bridgeKey,{signal:stop,started=Date.now(),onProgress=()=>{},onBuildProgress=()=>{},allowEmpty=false,practiceVersions:choices,fresh=false}={}){
 const remaining=()=>CORE_LIMIT-(Date.now()-started);
 const timeout=AbortSignal.timeout(Math.max(0,remaining()));
 const signal=stop?AbortSignal.any([stop,timeout]):timeout;
 const check=()=>{signal.throwIfAborted();if(remaining()<=0)throw new DOMException('Time limit reached','TimeoutError');};
 const settings=brainModel(),events=[];
 const client=brainClient(courseKey,bridgeKey,{settings,signal,onProgress,onRequest:m=>events.push(m)});
 return navigator.locks.request('uni-hub-brain-build:'+courseKey,{ifAvailable:true},async lock=>{
  if(lock===null)throw Error('A build or cleanup is already running for this course.');
  const progress=await getBrainRecord(courseKey,'progress','current');
  const active=await getBrainRecord(courseKey,'active','current');
  const plan=buildPlan(progress,active,{fresh});
  const generation=plan.generation||crypto.randomUUID();
  const identity={algorithm:plan.algorithm,generation};
  const runKind=fresh?'fresh':plan.resumable?'resume':plan.generation?'update':'new';
  let session,version,stats={},searchMs,firstCitationMs,missing=[];
  const report=async (next,message,phase='materials',gaps=missing)=>{
   missing=gaps;stats={...next,firstCitationMs,searchMs};
   const value={mode:'focused',...identity,runKind,phase,message,stats,searchMs,started,elapsedMs:Date.now()-started,gaps,updatedAt:new Date().toISOString()};
   await putBrainRecord(courseKey,'progress','current',value);
   onProgress(message);onBuildProgress(value);
  };
  const changed=()=>window.dispatchEvent(new CustomEvent('tutor-brain-updated',{detail:{courseKey}}));
  try{
   check();await report({},'Checking selected originals…');
   const all=await courseBrainItems(courseKey),chosen=new Set(selected),items=all.filter(i=>chosen.has(i.sourceKey));
   if(items.length!==chosen.size||(!items.length&&!allowEmpty))throw Error('Check the selected materials and try again.');
   const inventory=materialInventory(items),originals=await localOriginalReader(client,items);
   const index=await indexBrain(items,courseKey,{signal,onProgress,preferVisual:true});
   searchMs=Date.now()-started;
   await report({passages:index.passages.length},index.passages.length+' passages indexed locally');
   const visual=async(v,page)=>{
    if(version!==v.id){
     await session?.close();session=null;
     session=await openVisualSession(v,{signal,readFile:()=>originals.read(v)});version=v.id;
    }
    return (await session.render(page)).image;
   };
   const onPreview=async(entries,progress,gaps)=>{
    check();
    const snapshot={status:'partial',...identity,courseKey,started,sources:inventory,entries,stats:{...progress,passages:index.passages.length},unavailable:gaps};
    await putBrainRecord(courseKey,'focus-preview','current',snapshot);
    firstCitationMs??=Date.now()-started;
   };
   // Maintenance updates inherit only explicitly confirmed, unchanged ZIP versions.
   const previous=choices===undefined&&active?await getBrainRecord(courseKey,'build',active.id):null;
   const practiceVersions=inventory.filter(m=>/\.zip$/i.test(m.title)&&(choices??previous?.practiceVersions??[]).includes(m.versionId)).map(m=>m.versionId);
   const result=await focusCourse({items,index,settings,generation,ask:client.ask.bind(client),signal,report,visual,onPreview,practiceVersions,
    read:k=>getBrainRecord(courseKey,'focus',k),save:(k,v)=>putBrainRecord(courseKey,'focus',k,v)});
   stats={...result.stats,firstCitationMs,passages:index.passages.length,searchMs,visualOnly:index.passages.filter(p=>p.visualOnly).length};
   if(items.length&&!index.passages.length)result.gaps.push({title:'Search',reason:'No indexed passages'});
   const build=coreSnapshot(courseKey,inventory,{...result,stats});
   Object.assign(build,identity,{runKind});
   build.practiceVersions=practiceVersions;build.started=started;build.settings=settings;build.sourceFiles=originals.sourceFiles;
   check();
   if(build.status!=='complete'){
    await putBrainRecord(courseKey,'focus-preview','current',build);
    await report(stats,'Incomplete coverage. Previous Brain retained.','partial',build.unavailable);
    changed();return build;
   }
   await report(stats,'Saving the topic and exam maps…','saving');
   const latest=await courseBrainItems(courseKey);
   if(await brainHash(materialInventory(latest.filter(i=>chosen.has(i.sourceKey))))!==await brainHash(inventory))throw Error('Selected originals changed. Update the Brain again.');
   build.contents=brainContents(courseKey,latest,build,{selected:chosen});
   build.completedAt=new Date().toISOString();
   const lines=build.entries.map(e=>{
    const loc=e.locations[0],file=build.sourceFiles[e.sourceKey]||build.sourceFiles['desktop-excerpt:'+e.sourceKey];
    const label=inventory.find(s=>s.sourceKey===e.sourceKey).title+' · '+loc.label;
    const link=file?'['+label.replace(/[\[\]]/g,'')+'](../../../'+file.split('/').map(encodeURIComponent).join('/')+(loc.page?'#page='+loc.page:'')+')':label;
    return '## '+e.title+' · '+e.assessment+'\n\n'+e.content+'\n\n'+link;
   });
   await client.write('builds/'+build.id+'/Overview.md',[build.overview,...lines].join('\n\n'));
   await client.write('builds/'+build.id+'/state.json',build);
   check();await putBrainRecord(courseKey,'build',build.id,build);
   check();await client.folder({action:'derived-publish',buildId:build.id});
   check();await putBrainRecord(courseKey,'active','current',{id:build.id,...identity});
   check();stats.coreMs=Date.now()-started;await report(stats,items.length?'Core ready':'No selected materials','complete');
   changed();
   try{await client.folder({action:'derived-inventory',content:brainContentsText(build.contents)});}
   catch{build.warning='The Desktop contents list needs refreshing.';}
   return build;
  }catch(error){
   const missed=timeout.aborted||remaining()<=0;
   const message=missed?'20-minute target missed. Saved work retained.':stop?.aborted?'Paused. Saved work retained.':error.message;
   await report(stats,message,missed?'missed':stop?.aborted?'paused':'error');changed();
   if(missed)throw Error(message);throw error;
  }finally{
   await session?.close();
   if(events.length)await putBrainRecord(courseKey,'performance-history',crypto.randomUUID(),events).catch(()=>{});
  }
 });
}

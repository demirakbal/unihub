import {buildPlan,BRAIN_ALGORITHM} from './brain-version.js';
import {deleteCourseBrain} from './brain-retention.js';
import {showTutorPreferences} from './tutor-preferences.js';
import {getBrainRecord} from './brain-state.js';
import {courseBrainItems} from './desktop-brain.js';
import {visualFormat,renderVisual} from './visual-source.js';
import {indexBrain} from './tutor-brain.js';
import {retrieve} from './tutor-core.js';

export function node(tag,text){
 const e=document.createElement(tag);if(text!=null)e.textContent=text;return e;
}
export function action(text,click){
 const e=node('button',text);e.type='button';e.onclick=click;return e;
}
export function citedVersion(items,source){
 if(!source.versionId)return null;
 return items.find(i=>i.sourceKey===source.sourceKey)?.versions.find(v=>v.id===source.versionId)||null;
}
export async function showCitation(courseKey,source){
 const dialog=node('dialog'),title=node('h3',source.title),body=node('div');
 const abort=new AbortController();
 dialog.className='brain-reader';dialog.setAttribute('aria-label','Saved source page');
 const close=action('Close',()=>dialog.close());
 dialog.onclose=()=>{abort.abort();dialog.remove();};
 dialog.append(close,title,node('p',source.label||'Saved passage'),node('blockquote',source.text||''),body);
 document.body.append(dialog);dialog.showModal();close.focus();
 try{
  if(source.courseKey&&source.courseKey!==courseKey)throw Error('This citation belongs to a different course.');
  if(source.image){const img=node('img');img.src=source.image;img.alt=source.label||source.title;body.append(img);return;}
  if(source.sourceKey?.startsWith('attachment:'))return;
  body.textContent='Opening the cited version…';
  const v=citedVersion(await courseBrainItems(courseKey),source);
  if(!v)throw Error('This version is no longer available. Only the saved passage is shown.');
  const page=source.page||Number(source.label?.match(/^(?:Page|Slide) (\d+)/i)?.[1]);
  body.replaceChildren(node('small','Saved version '+v.id));
  if(page&&visualFormat(v)){
   const visual=await renderVisual(v,page,{signal:abort.signal});
   const img=node('img');img.src=visual.image;img.alt=v.title+' · page '+page;body.append(img);
  }else{
   const segments=[...(v.extraction?.segments||[]),...(v.ocr?.segments||[])];
   const s=segments.find(x=>x.label===source.label)||segments.find(x=>page&&(x.page||x.slide)===page);
   if(s?.text||v.text)body.append(node('pre',s?.text||v.text));
   else throw Error('Only the saved passage is available.');
  }
 }catch(e){if(!abort.signal.aborted)body.textContent=e.message;}
}
export function brainStatus(build,progress,items){
 const current=new Map(items.map(item=>[item.sourceKey,item.versions.at(-1)]));
 const stale=build?.sources.some(s=>current.get(s.sourceKey)?.id!==s.versionId||
  (s.path!=null&&s.path!==(current.get(s.sourceKey)?.path||'')));
 const pending=items.filter(i=>!build?.sources.some(s=>s.sourceKey===i.sourceKey)).length;
 const status=({missed:'20-minute target missed',partial:'Incomplete',error:'Stopped',paused:'Paused',materials:'Build in progress or interrupted',saving:'Saving or interrupted'})[progress?.phase];
 return status||(stale?'Needs update':buildPlan(progress,build).outdated?'Earlier algorithm · rebuild recommended':build?.sources.length?(pending?'Ready for selected sources':'Ready'):items.length?'Ready to build':'No sources');
}
export async function brainOverview(key,items){
 const active=await getBrainRecord(key,'active','current');
 const build=active?await getBrainRecord(key,'build',active.id):null;
 const progress=await getBrainRecord(key,'progress','current');
 const hasPreview=progress?.phase==='partial'||(progress?.phase!=='complete'&&progress?.stats?.firstCitationMs!=null);
 const pending=hasPreview?await getBrainRecord(key,'focus-preview','current'):null;
 const preview=pending&&(pending.started===progress.started||progress.phase==='partial')?pending:null;
 const state=brainStatus(build,progress,items);
 const plan=buildPlan(progress,active);
 const box=node('section');box.className='brain-overview';
 const stats=(preview||build)?.stats;
 const last=progress?.stats;
 const duration=ms=>ms==null?'—':(ms/1000).toFixed(1)+'s';
 const info=[state,stats&&stats.pages+' pages or sections',stats&&stats.passages+' passages',build&&'Last saved '+new Date(build.completedAt||build.createdAt).toLocaleString()].filter(Boolean);
 box.append(node('strong',info.join(' · ')));
 if(build)box.append(node('p',build.sources.filter(s=>items.some(i=>i.sourceKey===s.sourceKey&&i.versions.at(-1)?.id===s.versionId)).length+' of '+items.length+' current sources in the last build'));
 if(stats?.sampled!=null)box.append(node('p',stats.sampled+' sampled · '+stats.visual+' page images · '+stats.reused+' groups reused'));
 if(progress?.mode==='focused'&&progress.elapsedMs!=null)box.append(node('small','Last session · '+Math.floor(progress.elapsedMs/60000)+'m '+Math.floor(progress.elapsedMs/1000)%60+'s'));
 if(last?.requests!=null)box.append(node('p',[
  last.requests+' map requests',last.reused+' groups reused','Local index '+duration(last.searchMs),
  'First validated citation '+duration(last.firstCitationMs),
  progress.phase==='complete'?'Core '+duration(last.coreMs):'Core incomplete'
 ].join(' · ')));
 if(stats?.scheduleLinks?.length)box.append(node('p','Navigation only · '+stats.scheduleLinks.join(', ')+'. External pages were not read.'));
 if(stats?.assets)box.append(node('p',stats.assets+' ZIP images indexed by filename only. Image contents were not reviewed.'));
 if(stats?.metadata)box.append(node('small',stats.metadata+' hidden project settings skipped. '));
 if(stats?.admin)box.append(node('small',stats.admin+' administrative groups searchable without study topics.'));
 if(progress?.phase!=='complete'&&progress?.message)box.append(node('p',progress.message));
 if(progress?.gaps?.length){
  const details=node('details');details.append(node('summary','Missing coverage ('+progress.gaps.length+')'));
  for(const g of progress.gaps)details.append(node('p',g.title+(g.page?' · p. '+g.page:'')+' — '+g.reason));
  box.append(details);
 }
 const notice=node('p');notice.setAttribute('role','status');
 if(plan.outdated)box.append(node('p','Earlier Brain algorithm detected. Rebuild with '+BRAIN_ALGORITHM+' to use the current method. Earlier analysis will not be reused.'));
 if(progress?.runKind)box.append(node('small','Last attempt · '+progress.runKind+' · '+progress.algorithm));
 const button=action(plan.label,async()=>{
  try{const {showBrainBuilder}=await import('./brain-panel.js');await showBrainBuilder(key);}
  catch(e){notice.textContent=e.message;}
 });
 button.disabled=!items.length;box.append(button);
 const remove=action('Delete Brain',async()=>{
  remove.disabled=true;
  try{
   const result=await deleteCourseBrain(key);
   if(result)notice.textContent=result;
  }catch(error){notice.textContent=error.message;}
  finally{remove.disabled=false;}
 });
 remove.className='brain-delete';box.append(remove);
 for(const snapshot of [preview,build].filter(b=>b?.entries.length))box.append(action(snapshot===preview?'Preview partial map':'Topic and exam map',async()=>{
  try{const {showMap}=await import('./brain-map.js');await showMap(key,snapshot);}
  catch(e){notice.textContent=e.message;}
 }));
 box.append(action('How to teach me',async()=>{
  try{await showTutorPreferences(key);}catch(e){notice.textContent=e.message;}
 }));
 box.append(action('My progress',async()=>{
  try{
   const {studyRecords}=await import('./brain-memory.js');
   const {projectStudy}=await import('./study-tracker.js');
   const tracker=projectStudy(await studyRecords(key));
   const dialog=node('dialog');dialog.className='brain-reader';dialog.setAttribute('aria-label','My progress');
   dialog.append(action('Close',()=>dialog.close()),node('h2','My progress'));
   if(tracker.checkpoint)dialog.append(node('p',tracker.checkpoint.stoppedAt),node('p','Next · '+tracker.checkpoint.nextAction));
   if(tracker.plan)dialog.append(node('p',tracker.plan.title+' · '+tracker.schedule.completed+' of '+tracker.schedule.total+' steps complete'));
   dialog.append(node('p',tracker.skills.length?'Practice from saved chats. Confidence ratings are separate.':'No graded practice recorded yet.'));
   for(const skill of tracker.skills)dialog.append(node('p',skill.topic+' · '+skill.assessment+' · '+skill.independent+' independently correct · '+skill.assisted+' assisted'));
   for(const o of tracker.observations.slice(-20))dialog.append(node('p',o.topic+' · '+o.status+' · '+o.text));
   dialog.onclose=()=>dialog.remove();document.body.append(dialog);dialog.showModal();
  }catch(e){notice.textContent=e.message;}
 }));
 if(items.length){
  const lesson=node('details'),choose=node('select');
  choose.setAttribute('aria-label','Lecture original');
  const originals=items.map(i=>i.versions.at(-1)).filter(Boolean).sort((a,b)=>(a.fileName||a.title).localeCompare(b.fileName||b.title,'en',{numeric:true}));
  for(const v of originals)choose.add(new Option(v.fileName||v.title,v.id));
  lesson.append(node('summary','Study a lecture'),node('p','Sending the lesson request reads the chosen material in sections with your chat model. Saved sections are reused. This can take several requests.'),choose,action('Prepare chat prompt',()=>{
   const v=originals.find(o=>o.id===choose.value),input=document.getElementById('tutor-question');
   if(!v||!input||input.disabled||input.value.trim()){notice.textContent='Finish your current message before starting a lesson.';return;}
   window.dispatchEvent(new CustomEvent('tutor-lecture',{detail:{courseKey:key,title:v.fileName||v.title,versionId:v.id}}));
  }));
  box.append(lesson);
 }
 const form=node('form'),input=node('input'),hits=node('div');
 input.type='search';input.placeholder='Search saved materials';input.setAttribute('aria-label',input.placeholder);
 const search=node('button','Search');search.type='submit';form.append(input,search);
 form.onsubmit=async event=>{
  event.preventDefault();if(!input.value.trim())return;
  search.disabled=true;notice.textContent='Searching…';hits.replaceChildren();
  try{
   const index=await indexBrain(items,key,{preferVisual:true});
   const notes=(preview||build)?.entries||[];
   const hints=notes.flatMap(e=>{
    const v=index.documents.get(e.versionId)?.version;
    if(v?.sourceKey!==e.sourceKey||!e.locations?.[0]?.visual)return [];
    return [{title:v.title,versionId:v.id,sourceKey:v.sourceKey,...e.locations[0],text:'Visual study note · '+e.title+' — '+e.content}];
   });
   const found=retrieve(input.value,[...index.passages.filter(p=>!p.visualOnly),...hints]);
   notice.textContent=found.length?'':'No matching passages.';
   for(const hit of found)hits.append(action(hit.title+' · '+hit.label+' — '+hit.text.slice(0,100),()=>showCitation(key,hit)));
  }catch(e){notice.textContent=e.message;}finally{search.disabled=false;}
 };
 if(items.length)box.append(form);
 box.append(notice,hits);return {box,state};
}

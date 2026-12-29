import {archiveChoices,coverageMessage,elapsedLabel,scheduleLink} from './brain-coverage-options.js';
import {deleteCourseBrain} from './brain-retention.js';
import {buildPlan,BRAIN_ALGORITHM} from './brain-version.js';
import {confirmDialog} from './confirm-dialog.js';
import {buildPhase} from './brain-progress.js';
import {courseBrainItems} from './desktop-brain.js';
import {getBrainRecord,putBrainRecord} from './brain-state.js';
import {connectBrain} from './brain-client.js';
import {buildBrain,CORE_LIMIT} from './brain-builder.js';

const node=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
let opening;
export function showBrainBuilder(courseKey){
 if(opening)return opening;
 opening=openBrainBuilder(courseKey).catch(error=>{opening=null;throw error;});
 return opening;
}
async function openBrainBuilder(courseKey){
 const items=await courseBrainItems(courseKey);if(!items.length)throw Error('Add materials to Brain first.');
 let active=await getBrainRecord(courseKey,'active','current');
 const previous=await getBrainRecord(courseKey,'selection','current');
 const selected=new Set(Array.isArray(previous)?previous:previous?items.filter(i=>previous.selected.includes(i.sourceKey)||!previous.known.includes(i.sourceKey)).map(i=>i.sourceKey):items.map(i=>i.sourceKey));
 const dialog=node('dialog');dialog.className='brain-builder-dialog';
 const title=node('h2','Build Brain');title.id='brain-builder-heading';dialog.setAttribute('aria-labelledby',title.id);
 const intro=node('p','Index saved materials locally, then send selected excerpts and page images to ChatGPT. The core includes cited topics, exam references and a suggested study order. Detailed lessons are prepared on demand.');
 const count=node('p'),list=node('div');list.className='brain-build-selection';
 const archiveLabel=node('fieldset');archiveLabel.className='brain-archive-choices';
 const archives=archiveChoices(items);
 archiveLabel.hidden=!archives.length;
 archiveLabel.append(node('legend','Practice images in ZIP files'),node('small','Check only datasets used as exercise inputs. Uni Hub will index filenames. Add lesson and exam figures separately.'));
 const choices=archives.map(archive=>{
  const label=node('label'),check=node('input');check.type='checkbox';
  check.checked=!!previous?.practiceVersions?.includes(archive.id);
  label.append(check,archive.title+(archive.count?' · '+archive.count+' images':''));
  archiveLabel.append(label);return {...archive,check};
 });
 const ordered=[...items].sort((a,b)=>Number(scheduleLink(b.versions.at(-1)))-Number(scheduleLink(a.versions.at(-1))));
 const controls=node('div');controls.className='brain-build-controls';
 const all=node('button','Select all'),none=node('button','Clear selection'),start=node('button','Build Brain'),stop=node('button','Pause build'),close=node('button','Close');start.className='primary';stop.hidden=true;
 const fresh=node('button','Rebuild from scratch');
 const remove=node('button','Delete Brain');remove.className='brain-delete';
 const version=node('p');version.className='brain-version';
 for(const button of [all,none,start,fresh,stop,remove,close])button.type='button';
 const status=node('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
 const meter=node('progress'),checkpoint=node('p'),elapsed=node('p'),timing=node('p');meter.max=100;meter.hidden=true;meter.setAttribute('aria-label','Material processing progress');
 const details=node('details'),liveDetail=node('p'),savedDetail=node('p');details.className='brain-progress-details';details.append(node('summary','Details'),liveDetail,savedDetail,timing);
 const preview=node('button','Open cited results');preview.type='button';preview.hidden=true;
 preview.onclick=async()=>{
  try{
   const snapshot=await getBrainRecord(courseKey,'focus-preview','current');
   if(!snapshot||snapshot.started!==progress?.started)throw Error('This preview has been superseded.');
   const {showMap}=await import('./brain-map.js');await showMap(courseKey,snapshot);
  }catch(error){liveDetail.textContent=error.message;}
 };
 let running=false,controller,timer,started,progress;
 function showProgress(value){progress=value;
  preview.hidden=value?.stats?.firstCitationMs==null||value.phase==='complete';
  timing.textContent=Object.entries(value?.timings||{}).map(([name,t])=>`${name}: ${Math.round(t.ms/1000)}s`).join(' · ');const known=Number.isFinite(value?.total)&&value.total>0;meter.hidden=!value||['paused','partial','error','missed'].includes(value.phase)||(!running&&value.phase!=='complete');
  if(!running&&Number.isFinite(value?.elapsedMs))elapsed.textContent='Last session · '+elapsedLabel(value.elapsedMs);
  if(!running&&value?.phase==='partial'&&value.gaps?.length)status.textContent=coverageMessage(value.gaps);
  if(value?.phase==='complete')meter.value=100;else if(known)meter.value=100*value.done/value.total;else meter.removeAttribute('value');
  checkpoint.textContent=value?.mode==='focused'?(value.stats?.done||0)+(value.phase==='partial'&&value.stats?.groups?' of '+value.stats.groups:'')+' groups saved · '+(value.stats?.reused||0)+' reused':known?`${(100*value.done/value.total).toFixed(1)}% · ${value.done} / ${value.total} sections saved`:'';
  savedDetail.textContent=value?`Last checkpoint: ${value.message||buildPhase(value.phase)}`:'';
  if(running&&!controller?.signal.aborted)status.textContent=value?.message||buildPhase(value?.phase);

 }
 showProgress(await getBrainRecord(courseKey,'progress','current'));
 function paintPlan(){
  const plan=buildPlan(progress,active);
  start.textContent=plan.label;
  fresh.hidden=!plan.generation;
  version.textContent='Builder '+BRAIN_ALGORITHM+' · '+(plan.outdated?
   'Earlier algorithm detected. Only work from the current algorithm can be resumed.':
   plan.resumable?'Resume reuses compatible checkpoints. Rebuild starts a separate analysis.':
   plan.generation?'Update reuses compatible work. Rebuild starts a separate analysis.':'Ready to build from saved materials.');
 }
 paintPlan();
 function paint(){list.replaceChildren();for(const item of ordered){const v=item.versions.at(-1),label=node('label'),check=node('input');check.type='checkbox';check.checked=selected.has(item.sourceKey);check.disabled=running;check.onchange=()=>{check.checked?selected.add(item.sourceKey):selected.delete(item.sourceKey);update();};label.append(check,node('span',v.title+(scheduleLink(v)?' · Navigation only. External page will not be read.':'')));list.append(label);}update();}
 function update(){
  for(const choice of choices)choice.check.disabled=running||!selected.has(choice.sourceKey);
  remove.disabled=running;count.textContent=`${selected.size} of ${items.length} original materials selected from Brain`;start.disabled=fresh.disabled=running||!selected.size;all.disabled=none.disabled=running;stop.hidden=!running;close.disabled=running;}
 all.onclick=()=>{for(const i of items)selected.add(i.sourceKey);paint();};none.onclick=()=>{selected.clear();paint();};
 close.onclick=()=>dialog.close();stop.onclick=()=>{controller?.abort();status.textContent='Pausing the build. Completed documents and saved responses are retained.';};
 dialog.addEventListener('cancel',event=>{if(running){event.preventDefault();stop.click();}});dialog.addEventListener('close',()=>{dialog.remove();opening=null;});
 start.onclick=()=>{const plan=buildPlan(progress,active);return begin(plan.outdated&&!plan.generation);};
 fresh.onclick=()=>begin(true);
 remove.onclick=async()=>{
  if(running)return;
  remove.disabled=true;
  try{
   if(await deleteCourseBrain(courseKey))dialog.close();
  }catch(error){status.textContent=error.message;}
  finally{remove.disabled=false;}
 };
 async function begin(fromScratch){
  if(running||!selected.size)return;
  if(fromScratch&&!await confirmDialog({title:'Rebuild from scratch?',confirmLabel:'Rebuild from scratch',parent:dialog,
   message:'Analyze the selected originals with the current algorithm. This uses your ChatGPT allowance. Saved text and page references can be reused. Previous model analysis is ignored. Your last usable Brain stays available until the new one is ready.'}))return;
  if(!dialog.open||running)return;
  running=true;controller=new AbortController();started=Date.now();preview.hidden=true;status.textContent='Connecting to ChatGPT…';meter.hidden=false;meter.removeAttribute('value');
  const tick=()=>{elapsed.textContent='This session · '+elapsedLabel(Date.now()-started);};
  tick();timer=setInterval(tick,1000);paint();
  try{
   const practiceVersions=choices.filter(c=>selected.has(c.sourceKey)&&c.check.checked).map(c=>c.id);
   await putBrainRecord(courseKey,'selection','current',{selected:[...selected],known:items.map(i=>i.sourceKey),practiceVersions});
   const bridgeKey=await connectBrain({signal:AbortSignal.any([controller.signal,AbortSignal.timeout(Math.max(0,CORE_LIMIT-(Date.now()-started)))])}),onProgress=text=>{if(!controller.signal.aborted)liveDetail.textContent=text;};
   status.textContent='Preparing build…';
   const result=await buildBrain(courseKey,[...selected],bridgeKey,{started,fresh:fromScratch,practiceVersions,signal:controller.signal,onProgress,onBuildProgress:showProgress});
   if(result.status==='complete')active=result;
   status.textContent=result.status==='partial'
    ?coverageMessage(result.unavailable)
    :'Core ready · '+result.stats.pages+' pages or sections · '+result.entries.length+' topic references · '+result.stats.requests+' map requests. '+(result.stats.scheduleLinks.length?'Schedule links are navigation only. ':'')+(result.stats.assets?result.stats.assets+' practice images indexed by filename only. ':'')+(result.warning||'');

  }catch(error){
   if(Date.now()-started>=CORE_LIMIT&&!controller.signal.aborted){
    status.textContent='20-minute target missed. Saved work retained.';
   }else status.textContent=controller.signal.aborted&&error.name==='AbortError'?'Build paused. Saved work retained.':error.message;}
  finally{
   clearInterval(timer);
   const finished=progress?.started===started&&['complete','partial','paused','missed','error'].includes(progress.phase);
   elapsed.textContent='This session · '+elapsedLabel(finished?progress.elapsedMs:Date.now()-started);
   meter.hidden=!finished||progress.phase!=='complete';
   running=false;paintPlan();paint();
  }
 };
 controls.append(all,none,start,fresh,stop,preview,remove,close);dialog.append(title,intro,version,count,archiveLabel,list,controls,status,meter,checkpoint,elapsed,details);document.body.append(dialog);paint();dialog.showModal();start.focus();
}

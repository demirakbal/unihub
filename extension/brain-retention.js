import {readLibrary,brainKeptKey} from './library.js';
import {generatedBrainKeys,clearReviewedBrain,getBrainRecord} from './brain-state.js';

function ask(course,keys,progress){
 const node=(tag,text)=>{const el=document.createElement(tag);el.textContent=text;return el;};
 const dialog=document.createElement('dialog');
 dialog.className='brain-builder-dialog brain-retention';
 const title=node('h2','Keep this course’s Brain?');
 title.id='brain-retention-title';
 dialog.setAttribute('aria-labelledby',title.id);
 const counts={};
 for(const key of keys){
  const [,type]=JSON.parse(key);
  counts[type]=(counts[type]||0)+1;
 }
 const status=[];
 if(counts.build)status.push(counts.build+(counts.build===1?' saved build':' saved builds'));
 if(counts.draft)status.push(counts.draft+(counts.draft===1?' draft record':' draft records'));
 if(Number.isFinite(progress?.done)&&progress.total>0)status.push('last saved progress '+progress.done+' of '+progress.total+' sections');
 const description=node('p',course.name+' is unpinned. '+(status.length?status.join(' · ')+'. ':'')+keys.length+' generated records in this browser.');
 const details=node('p','Clearing removes generated notes, maps, cached analysis and build checkpoints. It keeps original materials, chats, personal notes, study history, Desktop files and helper records.');
 const controls=node('div','');controls.className='brain-build-controls';
 const keep=node('button','Keep Brain'),clear=node('button','Clear generated data'),later=node('button','Ask later');
 keep.className='primary';keep.autofocus=true;
 for(const button of [keep,clear,later])button.type='button';
 controls.append(keep,clear,later);
 const warning=node('p','');warning.setAttribute('role','alert');
 dialog.append(title,description,details,warning,controls);
 document.body.append(dialog);
 return new Promise(resolve=>{
  keep.onclick=()=>dialog.close('keep');
  later.onclick=()=>dialog.close('later');
  clear.onclick=()=>{
   title.textContent='Clear generated data for '+course.name+'?';
   warning.textContent='This cannot be undone. You will need the originals to rebuild.';
   clear.textContent='Permanently clear';
   controls.append(clear);
   clear.onclick=()=>dialog.close('clear');
   keep.focus();
  };
  dialog.onclose=()=>{dialog.remove();resolve(dialog.returnValue||'later');};
  dialog.showModal();
 });
}

async function clearIdleBrain(key,keys,progress,archive){
 const idle=(scope,work)=>navigator.locks.request(scope+key,{ifAvailable:true},lock=>{
  if(!lock)throw Error('This Brain is busy. Pause the build or finish the update before clearing.');
  return work();
 });
 await idle('uni-hub-brain-maintenance:',()=>idle('uni-hub-brain-build:',()=>idle('uni-hub-brain-lesson:',async()=>{
  const latest=await getBrainRecord(key,'progress','current');
  if(latest?.updatedAt!==progress?.updatedAt||latest?.buildId!==progress?.buildId)
   throw Error('The build changed. Review it again before clearing.');
  if(archive){
   const current=await generatedBrainKeys(key);
   if(current.length!==keys.length||keys.some((k,i)=>current[i]!==k))throw Error('The Brain changed. Review it again before clearing.');
   await archive();
  }
  if(keys.length)await clearReviewedBrain(key,keys);
 })));
 window.dispatchEvent(new CustomEvent('tutor-brain-updated',{detail:{courseKey:key}}));
}

function askDelete(name,count){
 const element=(tag,text='')=>{const el=document.createElement(tag);el.textContent=text;return el;};
 const dialog=element('dialog'),cancel=element('button','Cancel'),remove=element('button','Delete Brain');
 const archive=element('input'),label=element('label'),actions=element('div');
 dialog.className='brain-builder-dialog brain-retention';
 dialog.setAttribute('aria-label','Delete Brain');
 cancel.type=remove.type='button';cancel.autofocus=true;remove.className='brain-delete';
 archive.type='checkbox';archive.checked=false;remove.disabled=!count;
 archive.onchange=()=>{remove.disabled=!count&&!archive.checked;};
 label.append(archive,' Also move generated Desktop builds and maps to Uni Hub trash');
 actions.className='brain-build-controls';actions.append(cancel,remove);
 dialog.append(element('h2','Delete Brain for '+name+'?'),
  element('p',count?'This permanently removes '+count+' generated records in this browser, including maps, lesson caches and unfinished checkpoints.':'There are no generated Brain records in this browser.'),
  element('p','Your downloaded materials, extracted text, chats, teaching preferences, study progress and helper records stay in place. Desktop exports stay unless you select the option below.'),
  label,actions);
 document.body.append(dialog);
 return new Promise(resolve=>{
  cancel.onclick=()=>dialog.close('cancel');
  remove.onclick=()=>dialog.close('remove');
  dialog.onclose=()=>{dialog.remove();resolve(dialog.returnValue==='remove'?{archive:archive.checked}:null);};
  dialog.showModal();cancel.focus();
 });
}

export async function deleteCourseBrain(key,confirm=askDelete){
 const {courses}=await readLibrary();
 const name=courses.find(c=>c.courseKey===key)?.name||'Course '+key;
 const progress=await getBrainRecord(key,'progress','current');
 const keys=await generatedBrainKeys(key);
 const choice=await confirm(name,keys.length);
 if(!choice)return;
 if(!keys.length&&!choice.archive)return 'There is no generated Brain to delete.';
 const archive=choice.archive?async()=>{
  const {brainClient,connectBrain}=await import('./brain-client.js');
  const bridgeKey=await connectBrain({localOnly:true});
  const client=brainClient(key,bridgeKey,{settings:{}});
  const result=await client.folder({action:'archive-builds',operationId:crypto.randomUUID()});
  if(!result?.archived)throw Error('Desktop cleanup was not confirmed. The browser Brain is unchanged.');
 }:null;
 await clearIdleBrain(key,keys,progress,archive);
 return 'Generated Brain removed.';
}

async function stillUnpinned(key){
 const {courses}=await readLibrary();
 return courses.some(c=>c.courseKey===key&&c.pinned===false);
}

// One decision at a time, including across open dashboards. Do not start the
// native helper, material deletion flow or an inference just to tidy up.
export function reviewBrains(courses,say,{manual=false}={}){
 return navigator.locks.request('uni-hub-review-brains',async()=>{
  for(const course of courses){
   if(course.pinned!==false)continue;
   const key=course.courseKey,kept=brainKeptKey(key);
   if(!manual&&(await chrome.storage.local.get(kept))[kept])continue;
   const keys=await generatedBrainKeys(key);
   if(!keys.length){if(manual)say('No generated Brain data for this course in this browser.');continue;}
   if(!await stillUnpinned(key))continue;
   const progress=await getBrainRecord(key,'progress','current');
   const choice=await ask(course,keys,progress);
   if(choice==='later')return;
   await navigator.locks.request('uni-hub-pin:'+key,async()=>{
    if(!await stillUnpinned(key)){say('Course pin changed. Brain kept.');return;}
    if(choice==='keep'){
     await chrome.storage.local.set({[kept]:true});
     say('Brain kept. You can review it again from the course.');
    }else if(choice==='clear'){
     await clearIdleBrain(key,keys,progress);
     say('Cleared generated Brain data for '+course.name+' in this browser.');
    }
   });
  }
 }).catch(error=>say('Brain review stopped. '+error.message,true));
}

import {getBrainRecord,putBrainRecord} from './brain-state.js';
import {courseBrainItems,deleteBrainMaterial,syncDesktopBrain} from './desktop-brain.js';
import {connectBrain} from './brain-client.js';
export const brainUpdateState=courseKey=>getBrainRecord(courseKey,'maintenance','deletion');
const changed=courseKey=>window.dispatchEvent(new CustomEvent('tutor-brain-updated',{detail:{courseKey}}));
async function update(courseKey,record,{onProgress=()=>{}}={}){
 const save=async values=>{Object.assign(record,values,{updatedAt:new Date().toISOString()});await putBrainRecord(courseKey,'maintenance','deletion',record);};
 let progressWrites=Promise.resolve();
 const progress=text=>{record.message=text;onProgress(text);const snapshot={...record,updatedAt:new Date().toISOString()};progressWrites=progressWrites.then(()=>putBrainRecord(courseKey,'maintenance','deletion',snapshot));progressWrites.catch(()=>{});};
 try{
  await save({status:'updating',message:'Connecting to update Brain after deletion…'});changed(courseKey);onProgress(record.message);
  const bridgeKey=await connectBrain();
  // Reapply the durable deletion intent after an interrupted operation.
  for(const sourceKey of record.removed)await deleteBrainMaterial(courseKey,sourceKey,{bridgeKey});
  await syncDesktopBrain(courseKey,bridgeKey,{onProgress:progress});
  const items=await courseBrainItems(courseKey),active=new Set(items.map(i=>i.sourceKey));
  const selected=record.selected.filter(key=>active.has(key));
  const {buildBrain}=await import('./brain-builder.js');
  const build=await buildBrain(courseKey,selected,bridgeKey,{onProgress:progress,allowEmpty:true});
  if(build.status!=='complete')throw Error('Coverage is incomplete. Check the Brain panel.');
  await progressWrites;
  await save({status:'complete',buildId:build.id,message:'Brain updated from the remaining selected materials.'});
  changed(courseKey);onProgress(record.message);return record;
 }catch(error){
  await progressWrites.catch(()=>{});
  await save({status:'pending',message:'Material removed from Brain. Its Brain update is pending: '+error.message});
  changed(courseKey);throw Error(record.message);
 }
}
export async function deleteAndUpdateBrain(courseKey,sourceKey,options={}){
 return navigator.locks.request('uni-hub-brain-maintenance:'+courseKey,{ifAvailable:true},async lock=>{
  if(!lock)throw Error('A Brain update is already running for this course. Wait for it to finish.');
  const previous=await brainUpdateState(courseKey),active=await getBrainRecord(courseKey,'active','current');
  const build=active?.id?await getBrainRecord(courseKey,'build',active.id):null;
  const selection=await getBrainRecord(courseKey,'selection','current');
  const items=await courseBrainItems(courseKey);
  const selected=previous&&previous.status!=='complete'?previous.selected:build?.sources.map(s=>s.sourceKey)||(Array.isArray(selection)?selection:selection?.selected)||items.map(i=>i.sourceKey);
  const record={status:'pending',selected,removed:[...new Set([...(previous?.status!=='complete'?previous?.removed||[]:[]),sourceKey])],message:'Removing material and updating Brain…',updatedAt:new Date().toISOString()};
  await putBrainRecord(courseKey,'maintenance','deletion',record);
  await deleteBrainMaterial(courseKey,sourceKey);changed(courseKey);
  return update(courseKey,record,options);
 });
}
export async function resumeBrainUpdate(courseKey,options={}){
 return navigator.locks.request('uni-hub-brain-maintenance:'+courseKey,{ifAvailable:true},async lock=>{
  if(!lock)throw Error('A Brain update is already running for this course.');
  const record=await brainUpdateState(courseKey);if(!record||record.status==='complete')return record;
  return update(courseKey,record,options);
 });
}

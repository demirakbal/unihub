const key=course=>`uniHubLearningMemory:${course}`;
const kinds=new Set(['goal','difficulty','preference','quiz']);
const check=course=>{if(!/^[1-9][0-9]{0,17}$/.test(course))throw Error('Invalid learning course.');};
export async function readLearningMemory(course){check(course);const value=(await chrome.storage.local.get(key(course)))[key(course)]||[];if(!Array.isArray(value))throw Error('Learning memory could not be read.');return value;}
export async function updateLearningMemory(course,{id=null,kind,text}){
 check(course);if(!kinds.has(kind)||typeof text!=='string'||!text.trim()||text.length>1000)throw Error('Use a learning note of up to 1000 characters.');
 return navigator.locks.request(key(course),async()=>{
  const items=await readLearningMemory(course),old=id?items.find(i=>i.id===id):null;
  if(id&&!old)throw Error('That learning memory no longer exists.');
  if(!old&&items.length>=100)throw Error('Learning memory is full. Delete an older note first.');
  const item={id:old?.id||crypto.randomUUID(),kind,text:text.trim(),updatedAt:new Date().toISOString()};
  await chrome.storage.local.set({[key(course)]:old?items.map(i=>i.id===id?item:i):[...items,item]});return item;
 });
}
export async function deleteLearningMemory(course,id){
 check(course);if(typeof id!=='string'||!id)throw Error('Choose a learning memory.');
 return navigator.locks.request(key(course),async()=>{const items=await readLearningMemory(course);await chrome.storage.local.set({[key(course)]:items.filter(i=>i.id!==id)});return {deleted:items.some(i=>i.id===id)};});
}

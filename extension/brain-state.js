// Additive derived state. Original materials and chat databases are never migrated.
let connection;
function db(){
 if(!connection)connection=new Promise((resolve,reject)=>{
  const r=indexedDB.open('uniHubOrganizedBrainV1',1);
  r.onupgradeneeded=()=>r.result.createObjectStore('records',{keyPath:'key'}).createIndex('courseKey','courseKey');
  r.onsuccess=()=>resolve(r.result);r.onerror=()=>{connection=null;reject(r.error);};
 });return connection;
}
function key(courseKey,type,id){if(!/^[1-9][0-9]{0,17}$/.test(courseKey))throw Error('Choose a course.');return JSON.stringify([courseKey,type,id]);}
export async function getBrainRecord(courseKey,type,id){
 const database=await db();return new Promise((resolve,reject)=>{const r=database.transaction('records').objectStore('records').get(key(courseKey,type,id));r.onsuccess=()=>resolve(r.result?.value);r.onerror=()=>reject(r.error);});
}
export async function putBrainRecord(courseKey,type,id,value){
 const database=await db();return new Promise((resolve,reject)=>{const tx=database.transaction('records','readwrite');tx.objectStore('records').put({key:key(courseKey,type,id),courseKey,type,id,value});tx.oncomplete=()=>resolve(value);tx.onabort=tx.onerror=()=>reject(tx.error||Error('Brain update could not be saved.'));});
}
export async function brainRecords(courseKey,type,{withKeys=false}={}){
 key(courseKey,type,'');const database=await db();return new Promise((resolve,reject)=>{const r=database.transaction('records').objectStore('records').index('courseKey').getAll(courseKey);r.onsuccess=()=>resolve(r.result.filter(x=>Array.isArray(type)?type.includes(x.type):x.type===type).map(x=>withKeys?{id:x.id,value:x.value}:x.value));r.onerror=()=>reject(r.error);});
}

// Only generated build artifacts. Never infer that an unfamiliar record is
// disposable. In particular, study exchanges and pending job IDs live here too.
const buildTypes=new Set([
 'lesson','lesson-generation','focus','focus-preview','active','build','draft','progress','batch','exam-batch','exam-analysis',
 'document','document-mode','document-seed','document-response','document-reading',
 'document-reading-manifest','document-reconciliation','document-reconciliation-timeout',
 'document-review','document-review-progress','document-review-reference-recovery',
 'document-group-response','exam-group-response','exam-group-fallback',
 'exam-group-member-fallback','exam-question-repair'
]);
for(const name of ['coverage-packet','course-connections','original-verification']){
 for(const suffix of ['','-invalid','-repair','-attempt'])buildTypes.add(name+suffix);
}
// Read keys only. Loading every saved document on dashboard startup is expensive.
// On clear, compare the review snapshot and delete in the same transaction.
export const generatedBrainKeys=courseKey=>buildRecords(courseKey);
export function clearReviewedBrain(courseKey,expected){
 if(!Array.isArray(expected)||!expected.length)throw Error('Review the Brain data first.');
 return buildRecords(courseKey,expected);
}
async function buildRecords(courseKey,expected){
 key(courseKey,'');
 const database=await db();
 return new Promise((resolve,reject)=>{
  const tx=database.transaction('records',expected?'readwrite':'readonly');
  const store=tx.objectStore('records'),request=store.index('courseKey').getAllKeys(courseKey);
  let keys;
  request.onsuccess=()=>{
   keys=request.result.filter(encoded=>{
    const [course,type]=JSON.parse(encoded);
    return course===courseKey&&buildTypes.has(type);
   });
   if(!expected)return;
   if(keys.length!==expected.length||keys.some((k,i)=>k!==expected[i])){
    tx.abort();reject(Error('The Brain changed. Review it again before clearing.'));return;
   }
   for(const k of keys)store.delete(k);
  };
  tx.oncomplete=()=>resolve(keys);
  tx.onabort=()=>reject(tx.error||Error('Brain storage could not be updated.'));
 });
}
export const brainHash=async value=>[...new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(JSON.stringify(value))))].map(x=>x.toString(16).padStart(2,'0')).join('');

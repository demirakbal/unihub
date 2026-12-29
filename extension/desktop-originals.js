// Only immutable, hash-checked bytes enter this per-dashboard memory cache.
// Audit and build verification bypass it, so a warm preview cannot prove that
// the Desktop file still exists. No tokens or absolute paths are stored here.
export const DESKTOP='desktop-v1',STAGING='desktop-pending-v1';
export async function fileDigest(blob){
 const bytes=new Uint8Array(await crypto.subtle.digest('SHA-256',await blob.arrayBuffer()));
 return [...bytes].map(b=>b.toString(16).padStart(2,'0')).join('');
}
export function originalCache(limit=128*1024*1024){
 const recent=new Map();let total=0;
 function forget(key){if(recent.has(key)){total-=recent.get(key).size;recent.delete(key);}}
 return {
  get(key){
   const blob=recent.get(key);
   if(blob){recent.delete(key);recent.set(key,blob);}
   return blob;
  },
  put(key,blob){
   forget(key);if(!blob.size||blob.size>limit)return;
   while(total+blob.size>limit)forget(recent.keys().next().value);
   recent.set(key,blob);total+=blob.size;
  }
 };
}
const recent=originalCache(),loading=new Map();
const identity=r=>JSON.stringify([r.courseKey,r.sourceKey,r.versionId,r.hash]);
export function rememberOriginal(ref,blob){recent.put(identity(ref),blob);}

// Direct local reads never enter the durable job queue. A lost read can be
// requested again by the user without keeping the original inside a receipt.
export async function localRead(body,{bridgeKey,signal}={}){
 if(!['catalogue','read','read-source','verify-source'].includes(body.action))throw Error('Expected a read-only folder operation.');
 const key=bridgeKey||await (await import('./brain-client.js')).connectBrain({localOnly:true,signal});
 const timeout=AbortSignal.timeout(120000);
 const response=await fetch('http://127.0.0.1:11435/api/brain',{
  method:'POST',headers:{'Content-Type':'application/json','X-UniHub-Key':key},
  signal:signal?AbortSignal.any([signal,timeout]):timeout,body:JSON.stringify(body),cache:'no-store'
 });
 const value=await response.json();
 if(!response.ok)throw Error(value.error||'Desktop file unavailable. Check your local helper.');
 return value;
}
export async function readOriginal(ref,read=localRead){
 if(ref instanceof Blob)return ref;
 if(ref==null)return;
 if(ref.kind===STAGING&&ref.blob instanceof Blob)return ref.blob;
 if(ref.kind!==DESKTOP||!/^[a-f0-9]{64}$/.test(ref.hash))throw Error('Invalid original reference.');
 const key=identity(ref),cached=recent.get(key);
 if(cached)return cached;
 if(!loading.has(key))loading.set(key,(async()=>{
  const {courseKey,sourceKey,versionId,hash}=ref;
  const result=await read({action:'read-source',courseKey,sourceKey,versionId,expectedHash:hash,allowHistory:true});
  if(!result.exists||result.hash!==hash||typeof result.data!=='string')throw Error('Original missing or changed. Restore the matching Desktop file.');
  const bytes=Uint8Array.fromBase64?Uint8Array.fromBase64(result.data):Uint8Array.from(atob(result.data),c=>c.charCodeAt(0));
  const blob=new Blob([bytes],{type:ref.mime});
  if(blob.size!==ref.size||await fileDigest(blob)!==hash)throw Error('The saved version does not match the Desktop file.');
  rememberOriginal(ref,blob);return blob;
 })().finally(()=>loading.delete(key)));
 return loading.get(key);
}

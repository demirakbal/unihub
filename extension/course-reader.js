// Serialized into the user-granted Brightspace tab. Read-only, bounded requests.
// No background worker, completion updates, announcements or external crawling.
export async function courseRequest(request) {
  const origin = 'https://brightspace.rug.nl';
  const id = /^[1-9][0-9]{0,17}$/;
  if (location.origin !== origin || document.querySelector('input[type="password"]')) return {error:'Open Brightspace and sign in first.'};
  if (!id.test(request.courseKey)) return {error:'Choose a valid course.'};
  // Keep file bytes in this isolated world; return bounded chunks to the extension.
  const transfers=globalThis.__uniHubMaterialTransfers||(globalThis.__uniHubMaterialTransfers=new Map());
  function releaseTransfer(key){
    const transfer=transfers.get(key);
    if(!transfer)return;
    clearTimeout(transfer.timer);transfers.delete(key);transfer.release?.();
  }
  if(['file-chunk','file-release'].includes(request.operation)){
    const transfer=transfers.get(request.transferId);
    if(!transfer||transfer.courseKey!==request.courseKey)return {error:'The file transfer expired. Retry this material.'};
    clearTimeout(transfer.timer);
    if(request.operation==='file-release'){releaseTransfer(request.transferId);return {released:true};}
    transfer.timer=setTimeout(()=>releaseTransfer(request.transferId),120000);
    if(!Number.isSafeInteger(request.offset)||request.offset<0||request.offset>=transfer.blob.size)return {error:'Invalid file chunk.'};
    const bytes=new Uint8Array(await transfer.blob.slice(request.offset,request.offset+512*1024).arrayBuffer());
    let binary='';for(let i=0;i<bytes.length;i+=8192)binary+=String.fromCharCode(...bytes.subarray(i,i+8192));
    return {base64:btoa(binary)};
  }
  const base = `/d2l/api/le/1.82/${request.courseKey}/content/`;
  let path;
  if (request.operation === 'catalogue') path = base + 'toc';
  else if (request.operation === 'overview') path = base + 'overview';
  else if (['module','topic'].includes(request.operation) && id.test(request.id)) path = base + (request.operation === 'module' ? 'modules/' : 'topics/') + request.id;
  else if (request.operation === 'file') {
    try {
      const u = new URL(request.url, origin);
      if (u.origin !== origin || u.username || u.password || (u.search && u.search !== '?isCourseFile=true') || u.hash ||
          !new RegExp(`^/content/enforced/${request.courseKey}[-/]`).test(u.pathname) || /%2e|%2f|%5c/i.test(u.pathname)) throw Error();
      path = u.pathname;
    } catch { return {error:'Only files in the selected course’s content area can be collected. External resources can be saved as links.'}; }
  } else return {error:'Unsupported content request.'};
  // The reader is serialized into Brightspace. Share the byte budget across
  // injections in that isolated world, through the last chunk or expiry.
  function reserve(bytes,signal){
    const pool=globalThis.__uniHubDownloadPool??={used:0,waiting:[]};
    return new Promise((resolve,reject)=>{
      const ticket={bytes,start};
      function drain(){
        while(pool.waiting.length&&pool.used+pool.waiting[0].bytes<=100*1024*1024){
          pool.waiting.shift().start();
        }
      }
      function cancel(){
        pool.waiting.splice(pool.waiting.indexOf(ticket),1);reject(signal.reason);drain();
      }
      function start(){
        signal.removeEventListener('abort',cancel);
        pool.used+=bytes;
        resolve(()=>{pool.used-=bytes;drain();});
      }
      signal.throwIfAborted();
      signal.addEventListener('abort',cancel,{once:true});
      pool.waiting.push(ticket);drain();
    });
  }
  let release;
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(),request.operation==='file'?120000:30000);
  try {
    const response = await fetch(path,{credentials:'same-origin',redirect:'error',cache:'no-store',signal:controller.signal});
    if(!response.ok) return {error:response.status===429?'Brightspace is rate limiting requests. Stop and try later.':
      [401,403].includes(response.status)?'This content is unavailable to your current sign-in. Reopen Brightspace or check course access.':`Content unavailable (${response.status}). Nothing was saved.`,status:response.status};
    const mime=(response.headers.get('content-type')||'application/octet-stream').split(';')[0].trim();
    const limit=request.operation==='file'?100*1024*1024:5*1024*1024;
    if(Number(response.headers.get('content-length'))>limit){await response.body?.cancel();throw Error('This item exceeds the collection limit (100 MB per file, 5 MB per content response).');}
    if(!response.body)throw Error('Brightspace returned an empty response body.');
    let capacity=limit;
    if(request.operation==='file'){
      const length=Number(response.headers.get('content-length'));
      // Compressed or unknown lengths cannot bound decoded bytes. Large files
      // take the whole pool, so several 100 MiB responses never collect together.
      if(length>0&&length<=16*1024*1024&&!response.headers.get('content-encoding'))capacity=16*1024*1024;
      release=await reserve(capacity,controller.signal);
      controller.signal.throwIfAborted();
    }
    const reader=response.body.getReader(), chunks=[];let size=0;
    while(true){const {value,done}=await reader.read();if(done)break;size+=value.length;if(size>capacity){await reader.cancel();throw Error('This item is too large to collect. Open it in Brightspace instead.');}chunks.push(value);}
    const retrievedAt=new Date().toISOString();
    if(request.operation==='file'){
      const transferId=crypto.randomUUID(),blob=new Blob(chunks,{type:mime});
      transfers.set(transferId,{blob,courseKey:request.courseKey,release,timer:setTimeout(()=>releaseTransfer(transferId),120000)});
      release=null;
      return {transferId,mime,size,retrievedAt};
    }
    if(!mime.includes('json'))throw Error('Brightspace returned a sign-in page instead of course content. Sign in again.');
    return {data:JSON.parse(await new Blob(chunks).text()),retrievedAt};
  } catch(error){return {error:error.name==='AbortError'?'The request timed out. Try this item again.':error.message||'Could not read this item.'};}
  finally{clearTimeout(timer);release?.();}
}

// Only provider progress resets the helper deadline; connection keepalives do not.
export const BRAIN_IDLE_MS=10*60*1000;
export function activityWatchdog(onIdle,ms=BRAIN_IDLE_MS,{set=setTimeout,clear=clearTimeout}={}){
 let timer,closed=false;
 const touch=()=>{if(closed)return;clear(timer);timer=set(()=>{closed=true;onIdle();},ms);};
 touch();return {touch,close(){closed=true;clear(timer);}};
}
export function providerActivity(){
 const seen=new Set();
 return event=>{
  if(['response.output_text.delta','response.reasoning_summary_text.delta'].includes(event.type))return typeof event.delta==='string'&&event.delta.length>0;
  if(!['response.created','response.in_progress','response.output_item.added','response.output_item.done','response.content_part.added','response.content_part.done','response.reasoning_summary_part.added','response.reasoning_summary_part.done','response.completed'].includes(event.type))return false;
  const key=JSON.stringify([event.type,event.item_id||event.item?.id,event.output_index,event.content_index,event.summary_index]);
  if(seen.has(key))return false;seen.add(key);return true;
 };
}
// This exact non-streaming 403 is emitted before the helper accepts any work.
export function brainHttpError(response,value){
 const error=Error(value.error||'Brain request failed.');error.status=response.status;
 error.localBridgeRejected=response.status===403&&value.error==='Request not allowed.';
 return error;
}
export async function brainRequest(url,options,{signal,idleMs=BRAIN_IDLE_MS+60000,fetcher=fetch}={}){
 const controller=new AbortController();
 const watchdog=activityWatchdog(()=>controller.abort(new DOMException('No Brain response progress was received. Saved checkpoints are retained.','TimeoutError')),idleMs);
 const combined=signal?AbortSignal.any([signal,controller.signal]):controller.signal;
 let reader;
 try{
  combined.throwIfAborted();
  const response=await fetcher(url,{...options,signal:combined});
  if(!response.headers.get('content-type')?.includes('application/x-ndjson')){
   const value=await response.json();if(!response.ok)throw brainHttpError(response,value);return value;
  }
  reader=response.body.getReader();let buffer='';const decoder=new TextDecoder();
  while(true){
   const {done,value}=await reader.read();combined.throwIfAborted();
   if(done)throw Error('The Brain connection closed before completion. Saved checkpoints are retained.');
   buffer+=decoder.decode(value,{stream:true});if(buffer.length>2*1024*1024)throw Error('Brain response is too large.');
   let end;
   while((end=buffer.indexOf('\n'))>=0){
    const line=buffer.slice(0,end);buffer=buffer.slice(end+1);if(!line.trim())continue;
    const frame=JSON.parse(line);
    if(frame.type==='progress')watchdog.touch();
    else if(frame.type==='result'){
     if(frame.status>=400){const error=Error(frame.data.error||'Brain request failed.');error.status=frame.data.code==='BRAIN_REQUEST_TOO_LARGE'?413:frame.status;if(frame.data.code==='BRAIN_IDLE_TIMEOUT')error.name='TimeoutError';throw error;}
     return frame.data;
    }
   }
  }
 }finally{watchdog.close();if(reader){await reader.cancel().catch(()=>{});reader.releaseLock();}}
}

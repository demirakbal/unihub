import {brainHttpError} from './brain-transport.js';
import {brainHash,getBrainRecord,putBrainRecord} from './brain-state.js';

const delay=(ms,signal)=>new Promise((resolve,reject)=>{
 signal?.throwIfAborted();const stop=()=>{clearTimeout(timer);reject(signal.reason);};
 const timer=setTimeout(()=>{signal?.removeEventListener('abort',stop);resolve();},ms);signal?.addEventListener('abort',stop,{once:true});
});
// A retry recovers a receipt/result for the SAME id, never submits a new model job.
export async function brainJob(courseKey,route,body,{signal,exchange,onProgress=()=>{},onTiming=()=>{},records={hash:brainHash,get:getBrainRecord,put:putBrainRecord}}){
 const started=performance.now(),wallStarted=Date.now(),timing={reconnections:0,polls:0},key=await records.hash([route,body]);
 timing.fingerprintMs=Math.round(performance.now()-started);
 let receipt=await records.get(courseKey,'request-transport',key);
 if(!receipt||receipt.state==='consumed'){
  receipt={id:crypto.randomUUID(),state:'pending',route,createdAt:new Date().toISOString()};
  await records.put(courseKey,'request-transport',key,receipt);
 }
 timing.receiptReadyMs=Math.round(performance.now()-started);
 const remember=async state=>{receipt={...receipt,state,updatedAt:new Date().toISOString()};await records.put(courseKey,'request-transport',key,receipt);};
 let state,lastPhase='',lastRecord;
 const send=async request=>{
  for(let attempt=0;;attempt++){
   try{return await exchange(request,signal);}catch(e){
    signal?.throwIfAborted();
    if(!(e instanceof TypeError||e.name==='TimeoutError'))throw e;
    if(attempt===3){const error=Error('The local connection is unavailable. The saved request is retained; Resume reconnects to it without repeating the analysis or Desktop operation.');error.name='ConnectionError';error.code='BRAIN_CONNECTION_LOST';throw error;}
    timing.reconnections++;onProgress('Reconnecting to the saved request; completed work will be reused…');
    await delay([1000,2000,5000][attempt],signal);
   }
  }
 };
 try{
  // Always reconcile the saved receipt first, including after a page reload.
  state=await send({action:'status',id:receipt.id});
  timing.statusReceivedMs=Math.round(performance.now()-started);
  // A recovered request may finish cancelling after our first status read.
  // Renew it once during this Resume; never replay an uncertain Desktop write
  // or loop over cancellation of a freshly submitted request.
  const recoverCancellation=route==='/api/chat'&&state.state!=='missing';
  let renewed=false;
  if(state.state==='missing')state=await send({action:'start',id:receipt.id,route,body});
  timing.acceptedMs=Math.round(performance.now()-started);
  while(state.state==='running'||(state.state==='cancelled'&&recoverCancellation&&!renewed)){
   if(state.state==='cancelled'){
    signal?.throwIfAborted();renewed=true;
    receipt={id:crypto.randomUUID(),state:'pending',route,createdAt:new Date().toISOString()};
    await records.put(courseKey,'request-transport',key,receipt);
    state=await send({action:'start',id:receipt.id,route,body});
    continue;
   }
   lastRecord=state;const p=state.progress||{},phase=p.phase||'working';
   onProgress(`${route==='/api/brain'?'Desktop':'Analysis'}: ${phase}${p.path?' · '+p.path:''}${p.outputCharacters?' · '+p.outputCharacters+' response characters':''}`);
   if(phase!==lastPhase){(timing.phases ||= {})[phase]=Math.round(performance.now()-started);lastPhase=phase;}
   if(timing.polls)await delay(route==='/api/brain'&&timing.polls<10?100:1000,signal);
   timing.polls++;state=await send({action:'status',id:receipt.id});
  }
  timing.jobId=receipt.id;
  timing.helper=state.result?.requestTiming||state.requestTiming||state.progress?.timing||null;
  if(state.state==='completed'){
   // Keep the receipt as history. Subsequent fresh operations receive a new id.
   // Keep successful model results addressable even if the page closes before
   // the caller saves its document/group checkpoint. Exact input includes model.
   await remember(route==='/api/chat'?'completed':'consumed');return {...state.result,transportTiming:timing};
  }
  if(state.state==='missing')throw Error('The helper lost this accepted request. Its outcome is unknown; saved checkpoints are retained.');
  // A restarted helper can have committed a Desktop write without its receipt.
  // Keep that identity pending rather than blindly replaying a mutation.
  if(state.state!=='interrupted'||route==='/api/chat'||['scan','read','catalogue','read-source','verify-source'].includes(body.action))await remember('consumed');
  const e=Error(state.error||'The saved Brain request did not complete.');e.status=state.status;e.code=state.code;e.requestTiming=timing.helper;
  if(state.code==='BRAIN_REQUEST_TOO_LARGE')e.status=413;
  if(state.code==='BRAIN_IDLE_TIMEOUT')e.name='TimeoutError';
  if(state.state==='cancelled')e.name='AbortError';throw e;
 }catch(e){
  timing.helper ||= lastRecord?.progress?.timing||null;
  if(signal?.aborted){
   // Cancellation delivery is not acknowledgement. Use a separate bounded
   // signal because the build signal is already aborted. Desktop writes finish
   // safely rather than being cancelled halfway through a mutation.
   try{
    const confirmation=AbortSignal.timeout(10000);
    let stopped=await exchange({action:route==='/api/chat'?'cancel':'status',id:receipt.id},confirmation);
    while(stopped.state==='running'){
     await delay(100,confirmation);
     stopped=await exchange({action:'status',id:receipt.id},confirmation);
    }
    if(!['cancelled','completed','error','interrupted'].includes(stopped.state))throw Error('Request outcome is unknown.');
   }catch(cause){
    const unconfirmed=Error('Stop not confirmed. The helper may still be working. Saved checkpoints are retained; Resume reconnects to the saved request.');
    unconfirmed.code='BRAIN_STOP_UNCONFIRMED';unconfirmed.cause=cause;unconfirmed.transportTiming=timing;throw unconfirmed;
   }
  }
  e.transportTiming=timing;throw e;
 }finally{timing.totalMs=Math.round(performance.now()-started);timing.wallClockMs=Date.now()-wallStarted;onTiming(timing);}
}

export async function jobExchange(request,bridgeKey,{signal,timeoutMs=30000}={}){
 const response=await fetch('http://127.0.0.1:11435/api/brain-job',{
  method:'POST',headers:{'Content-Type':'application/json','X-UniHub-Key':bridgeKey},body:JSON.stringify(request),
  signal:signal?AbortSignal.any([signal,AbortSignal.timeout(timeoutMs)]):AbortSignal.timeout(timeoutMs)
 });
 const value=await response.json();if(!response.ok)throw brainHttpError(response,value);return value;
}

import {localRead} from './desktop-originals.js';
import {brainBody,inspectBrainRequest,jsonBytes,BRAIN_WIRE_BYTES} from './brain-request-budget.js';
import {brainJob,jobExchange} from './brain-job-client.js';
import {readLibrary} from './library.js';
import {readModelDefault} from './model-preferences.js';
import {compactBrainReferences} from './brain-reference-codec.js';
import {getBrainRecord,brainHash} from './brain-state.js';
export async function connectBrain({signal,localOnly=false}={}){
 signal?.throwIfAborted();
 let cancel;
 const aborted=new Promise((_,reject)=>{cancel=()=>reject(signal.reason);signal?.addEventListener('abort',cancel,{once:true});});
 let result;
 try{result=await Promise.race([chrome.runtime.sendMessage({type:'tutor-lifecycle',action:localOnly?'status':'start',theme:document.documentElement.dataset.theme}),aborted]);}
 finally{signal?.removeEventListener('abort',cancel);}
 signal?.throwIfAborted();
 // The local helper authenticates folder requests with its bridge key alone.
 if(localOnly){
  if(!result?.bridgeKey||!['running','stopped','connecting'].includes(result.state))throw Error(result?.state==='error'&&result.message||'Reload Uni Hub to reconnect the local folder helper.');
 }else if(result?.state!=='running'||!result.bridgeKey)throw Error(result?.message||'Sign in to ChatGPT in the tutor, then build again.');
 if(result.protocolVersion!==30)throw Error('Reload the Uni Hub extension to activate the updated Brain helper. In brave://extensions or chrome://extensions, click Reload on Uni Hub, then reopen the dashboard. Saved materials are kept.');
 if(!result.brainFolders)throw Error('Reload the Uni Hub extension to connect the folder helper.');
 if(!result.brainJobs)throw Error('Reload the Uni Hub extension to activate reconnectable Brain requests. Saved checkpoints are retained.');
 return result.bridgeKey;
}
export function brainModel(){
 const saved=readModelDefault('brain');return {model:saved.model,reasoningEffort:saved.effort};
}
export function brainClient(courseKey,bridgeKey,{signal,settings=brainModel(),onRequest=()=>{},onProgress=()=>{},folderTimeoutMs=30000,throughput}={}){
 const budgetDecisions=[];
 async function exchange(path,request,requestSignal){
  for(let attempt=0;attempt<2;attempt++){
   requestSignal?.throwIfAborted();
   try{
    return await jobExchange(request,bridgeKey,{signal:requestSignal,timeoutMs:folderTimeoutMs});
   }catch(error){
    requestSignal?.throwIfAborted();
    if(!error.localBridgeRejected)throw error;
    const connectionError=()=>Error('The local Brain helper connection changed. Refresh Uni Hub and resume the build. Saved checkpoints are retained.');
    if(attempt)throw connectionError();
    // Retry only a rejection before work began, and only with a freshly authenticated native key.
    const freshKey=await connectBrain({signal:requestSignal,localOnly:path==='/api/brain'});
    if(freshKey===bridgeKey)throw connectionError();
    bridgeKey=freshKey;
   }
  }
 }
 const post=(path,body,label='')=>brainJob(courseKey,path,body,{signal,exchange:(request,s)=>exchange(path,request,s),onProgress:text=>onProgress(label?label+' · '+text:text)});
 return {
  fits:(instructions,data,attachments)=>{const stats=inspectBrainRequest(instructions,data,attachments,settings);if(!stats.fits){budgetDecisions.push({...stats,material:data.material?.fileName||data.material?.title||null});if(budgetDecisions.length>100)budgetDecisions.shift();}return stats.fits;},
  async ask(instructions,data,{images=[],files=[]}={}){
   const started=performance.now(),stats=inspectBrainRequest(instructions,data,{images,files},settings);
   const ticket=throughput?.begin();
   let response,error,preparedMs=0,parseMs=0,referenceCompression=null;
   try{
    const originalBody=brainBody(instructions,data,{images,files},settings);
    // Recover pre-upgrade completed/in-flight receipts before using compact IDs.
    const previous=await getBrainRecord(courseKey,'request-transport',await brainHash(['/api/chat',originalBody]));
    const codec=compactBrainReferences(data),reuseOriginal=previous&&previous.state!=='consumed';
    const body=reuseOriginal?originalBody:brainBody(instructions,codec.data,{images,files},settings);
    referenceCompression=reuseOriginal?{reusedOriginalReceipt:true}:codec.stats;
    if(jsonBytes(body)>BRAIN_WIRE_BYTES){const e=Error('Brain request exceeds the local memory budget.');e.status=413;throw e;}
    preparedMs=Math.round(performance.now()-started);
    response=await post('/api/chat',body,data.material?.fileName||data.material?.title||data.stage||'Brain analysis');
    if(!response.message?.content)throw Error('ChatGPT returned no Brain update.');
    const parseStarted=performance.now(),parsed=JSON.parse(response.message.content.trim().replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,'')),value=reuseOriginal?parsed:codec.expand(parsed);parseMs=Math.round(performance.now()-parseStarted);return value;
   }catch(e){error=e;throw e;}finally{
    const wallMs=performance.now()-started,providerMs=response?.requestTiming?.totalMs;
    // Recovered receipts arrive quickly but contain their original timing. Do not
    // mistake that cache hit for a new successful concurrency experiment.
    throughput?.finish(ticket,{durationMs:providerMs&&wallMs>=providerMs*.8?wallMs:0,output:response?.message?.content?.length||0,status:error?(error.status||500):200,paused:signal?.aborted});
    // Diagnostics must never fail the build or contain source text/attachments.
    try{await onRequest({...stats,concurrency:throughput?.snapshot(),splitDecisions:budgetDecisions.splice(0),at:new Date().toISOString(),material:data.material?.fileName||data.material?.title||null,documents:data.documents?.map(d=>d.material?.fileName||d.sourceKey)||null,stage:data.stage||(/TARGETED ORIGINAL REVIEW/.test(instructions)?'review':/COMPLETE document/.test(instructions)?'reading':'other'),durationMs:Math.round(performance.now()-started),status:error?(signal?.aborted?'paused':'error'):'completed',errorType:error?.name||null,providerUsage:response?.providerUsage||null,requestTiming:response?.requestTiming||error?.requestTiming||null,transportTiming:response?.transportTiming||error?.transportTiming||null,preparedMs,parseMs,referenceCompression});}catch{}
   }
  },
  async folder(values){
   const started=performance.now();let response,error;
   try{
    if(['read','read-source'].includes(values.action)){
     response=await localRead({courseKey,...values},{bridgeKey,signal});return response;
    }
    const library=await readLibrary(),courseName=library.courses.find(c=>c.courseKey===courseKey)?.name||`Course ${courseKey}`;response=await post('/api/brain',{courseKey,courseName,...values});return response;}
   catch(e){error=e;throw e;}
   finally{try{await onRequest({at:new Date().toISOString(),stage:'Desktop '+values.action,material:values.path||null,durationMs:Math.round(performance.now()-started),status:error?'error':'completed',errorType:error?.name||null,requestTiming:response?.requestTiming||null,transportTiming:response?.transportTiming||error?.transportTiming||null});}catch{}}
  },
  async write(path,content){return this.folder({action:'derived-write',path,content:typeof content==='string'?content:JSON.stringify(content,null,2)});}
 };
}

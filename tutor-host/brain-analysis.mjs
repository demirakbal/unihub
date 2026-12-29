import {performance} from 'node:perf_hooks';
import {requestModel} from '../extension/tutor-models.js';
import {PROVIDER_FILE_BYTES} from '../extension/brain-request-budget.js';
import {activityWatchdog,providerActivity} from '../extension/brain-transport.js';
import path from 'node:path';

export async function runBrainAnalysis(body,{signal,onProgress,token,providerError}){
 const started=performance.now(),wallStarted=Date.now(),timing={};
 const mark=name=>timing[name]=Math.round(performance.now()-started);
 const check=(ok,message)=>{if(!ok)throw Error(message);};
 const controller=new AbortController(),combined=AbortSignal.any([signal,controller.signal]);
 let watchdog,idle=false;
 try{
  combined.throwIfAborted();
  check(body.brainProgress===true&&body.enableSteering!==true,'Invalid Brain analysis request.');
  const {model,effort}=requestModel(body);
  check(Array.isArray(body.messages)&&body.messages.length<=12,'Invalid Brain messages.');
  let instructions='',input=[],fileBytes=0,imageCount=0;
  for(const m of body.messages){
   check(typeof m.content==='string'&&m.content.length<=200000,'Brain message is too large.');
   if(m.role==='system'){instructions+=m.content+'\n';continue;}
   check(m.role==='user','Unsupported Brain message.');
   const content=[{type:'input_text',text:m.content}];
   check(!m.images||Array.isArray(m.images),'Invalid page images.');
   for(const image of m.images||[]){check(typeof image==='string'&&image.length<=8*1024*1024&&/^[A-Za-z0-9+/=]+$/.test(image),'Invalid page image.');check(++imageCount<=1500,'Too many page images.');content.push({type:'input_image',image_url:'data:image/jpeg;base64,'+image});}
   check(!m.files||Array.isArray(m.files)&&m.files.length<=5,'Choose up to five documents.');
   for(const file of m.files||[]){
    check(['pdf','pptx'].includes(file.format)&&typeof file.data==='string'&&file.data.length<=Math.ceil(PROVIDER_FILE_BYTES/3)*4&&/^[A-Za-z0-9+/]+={0,2}$/.test(file.data),'Invalid saved document.');
    const bytes=Buffer.from(file.data,'base64');
    check(bytes.length<PROVIDER_FILE_BYTES&&bytes.toString('base64')===file.data,'Invalid document size or encoding.');
    check(file.format==='pdf'?bytes.subarray(0,5).toString()==='%PDF-':bytes[0]===80&&bytes[1]===75,'Document format mismatch.');
    fileBytes+=bytes.length;check(fileBytes<=PROVIDER_FILE_BYTES,'Combined files exceed 50 MB.');
    const mime=file.format==='pdf'?'application/pdf':'application/vnd.openxmlformats-officedocument.presentationml.presentation';
    content.push({type:'input_file',filename:path.basename(file.filename||'saved-document.'+file.format).slice(0,180),file_data:`data:${mime};base64,${file.data}`});
   }
   input.push({role:'user',content});
  }
  mark('inputPreparedMs');onProgress({phase:'authenticating',timing});
  const access=await token();combined.throwIfAborted();mark('authReadyMs');
  const serialized=JSON.stringify({model,reasoning:{effort,...(effort!=='none'?{summary:'auto'}:{})},instructions,input,store:false,stream:true});
  mark('providerRequestMs');onProgress({phase:'waiting-for-provider',timing});
  watchdog=activityWatchdog(()=>{idle=true;controller.abort();});
  const response=await fetch('https://api.openai.com/v1/responses',{method:'POST',headers:{Authorization:'Bearer '+access,'Content-Type':'application/json'},body:serialized,signal:combined});
  mark('providerHeadersMs');
  if(!response.ok){let data={};try{data=await response.json();}catch{}const e=Error(providerError(data,response.status));e.status=response.status;if(response.status===413||['context_length_exceeded','request_too_large','image_count_exceeded'].includes(data?.error?.code))e.code='BRAIN_REQUEST_TOO_LARGE';throw e;}
  let buffer='',text='',completed=false,providerUsage=null,events=0,lastProgress=0;
  const decoder=new TextDecoder(),meaningful=providerActivity();
  for await(const chunk of response.body){
   buffer+=decoder.decode(chunk,{stream:true});check(buffer.length<2*1024*1024,'Brain response is too large.');
   let end;
   while((end=buffer.indexOf('\n'))>=0){
    const line=buffer.slice(0,end).trim();buffer=buffer.slice(end+1);if(!line.startsWith('data:')||line==='data: [DONE]')continue;
    const event=JSON.parse(line.slice(5));events++;if(timing.firstEventMs===undefined)mark('firstEventMs');
    if(meaningful(event)){watchdog.touch();mark('lastActivityMs');}
    if(event.type==='response.reasoning_summary_text.delta'&&timing.firstReasoningMs===undefined)mark('firstReasoningMs');
    if(event.type==='response.output_text.delta'){
     if(timing.firstOutputMs===undefined)mark('firstOutputMs');text+=event.delta;mark('lastOutputMs');check(text.length<64000,'Brain response is too large.');
    }
    if(event.type==='response.completed'){
     completed=true;mark('providerCompletedMs');const usage=event.response?.usage;
     if(usage)providerUsage={inputTokens:usage.input_tokens??null,outputTokens:usage.output_tokens??null,reasoningTokens:usage.output_tokens_details?.reasoning_tokens??null};
    }
    if(['response.failed','response.incomplete','error'].includes(event.type)){
     const data=event.response||event,e=Error(providerError(data,502));
     if(['context_length_exceeded','request_too_large','image_count_exceeded'].includes(data?.error?.code||data.code))e.code='BRAIN_REQUEST_TOO_LARGE';throw e;
    }
    if(performance.now()-lastProgress>=1000||completed){lastProgress=performance.now();onProgress({phase:timing.firstOutputMs!==undefined?'generating-response':'processing-input',timing:{...timing},events,outputCharacters:text.length});}
    if(completed)break;
   }
   if(completed)break;
  }
  combined.throwIfAborted();check(completed,'ChatGPT did not finish this Brain response.');
  const cleaned=text.trim().replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,'');JSON.parse(cleaned);mark('totalMs');timing.wallClockMs=Date.now()-wallStarted;
  timing.providerHeaderWaitMs=timing.providerHeadersMs-timing.providerRequestMs;
  if(timing.firstOutputMs!==undefined){timing.waitForOutputMs=timing.firstOutputMs-timing.providerRequestMs;timing.outputGenerationMs=timing.lastOutputMs-timing.firstOutputMs;}
  return {message:{content:cleaned},model,reasoningEffort:effort,provider:'chatgpt',providerUsage,requestTiming:timing};
 }catch(e){
  mark('totalMs');timing.wallClockMs=Date.now()-wallStarted;if(idle){e=Error('ChatGPT sent no observable progress for 10 minutes. Saved checkpoints are retained.');e.code='BRAIN_IDLE_TIMEOUT';e.name='TimeoutError';}
  e.requestTiming=timing;throw e;
 }finally{watchdog?.close();}
}

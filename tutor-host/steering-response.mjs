import path from 'node:path';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
// Reuse the bundled native-helper runtime; do not install or download a transport.
const {Client}=require(path.resolve(path.dirname(process.execPath),'../node_modules/faye-websocket'));
export class SteeringResponse{
 constructor({access,request,signal,providerError}){
  this.artifactRevision=0;this.responseRevision=0;this.artifactSnapshot=null;this.chartSnapshot=null;this.progressTimes=new Map();this.progressEntries=new Map();this.outputText='';this.updates=[];this.items=new Map();this.summaries=new Map();this.id=null;this.done=false;this.pending=false;this.ack=null;this.response=null;this.failures=[];this.currentCompleted=false;
  this.ready=new Promise((resolve,reject)=>{this.readyResolve=resolve;this.readyReject=reject;});this.ready.catch(()=>{});
  this.result=new Promise((resolve,reject)=>{this.resolve=resolve;this.reject=reject;});this.result.catch(()=>{});
  this.ws=new Client('wss://api.openai.com/v1/responses',[],{headers:{Authorization:`Bearer ${access}`},maxLength:4*1024*1024});
  this.abort=()=>this.fail(Error('Answer cancelled.'));signal.addEventListener('abort',this.abort,{once:true});this.signal=signal;
  this.ws.on('open',()=>{if(signal.aborted){this.abort();return;}this.ws.send(JSON.stringify({type:'response.create',...request}));});
  this.ws.on('error',()=>this.fail(Error('The ChatGPT steering connection failed. No request was retried.')));
  this.ws.on('close',()=>{if(!this.done)this.fail(Error('The ChatGPT steering connection closed before the answer finished. No request was retried.'));});
  this.ws.on('message',event=>{
   try{
    const raw=JSON.parse(event.data),e=raw.type==='message'&&raw.message?raw.message:raw;
    if(e.type==='response.created'){
     this.captureFiles(this.outputText);this.responseRevision=this.artifactRevision;
     this.id=e.response.id;this.items.clear();this.outputText='';this.pending=false;this.currentCompleted=false;this.readyResolve();
    }else if(e.type==='response.output_text.delta'){
     this.outputText+=e.delta;
     if(this.outputText.length>64000)throw Error('ChatGPT response is too large.');
     // Read only complete JSON strings in the leading updates array; never render partial JSON or HTML.
     const prefix=this.outputText.trimStart().replace(/^```(?:json)?\s*/, '');
     const start=prefix.match(/^\{\s*"updates"\s*:\s*\[/);
     if(start){
      let rest=prefix.slice(start[0].length);const updates=[];
      while(updates.length<2){
       const match=rest.match(/^\s*("(?:[^"\\]|\\.)*")\s*(,|\])/s);
       if(!match)break;
       let text;try{text=JSON.parse(match[1]);}catch{break;} // Invalid progress text must not discard the final response.
       if(text.trim()&&text.length<=1000)updates.push(text);
       rest=rest.slice(match[0].length);if(match[2]===']')break;
      }
      this.updates=updates;
      updates.forEach((text,index)=>this.saveProgress(`${this.id}:update:${index}`,text));
     }
    }else if(e.type==='response.output_item.done'){
     this.items.set(e.output_index,e.item);
     if(e.item?.type==='message')this.captureFiles((e.item.content||[]).filter(part=>part.type==='output_text').map(part=>part.text).join(''));
    }else if(e.type==='response.reasoning_summary_text.delta'||e.type==='response.reasoning_summary_text.done'){
     const key=`${this.id}:${e.item_id}:${e.summary_index}`;
     this.summaries.set(key,e.type.endsWith('.done')?e.text:(this.summaries.get(key)||'')+e.delta);
     this.saveProgress(key,this.summaries.get(key));
     if([...this.summaries.values()].join('').length>64000)throw Error('Reasoning summary is too large.');
    }else if(e.type==='response.steer.accepted'){
     this.pending=true;
     if(this.ack){clearTimeout(this.ack.timer);this.ack.resolve({accepted:true});this.ack=null;}
    }else if(e.type==='response.steer.failed'){
     const code=e.error?.code||e.steer?.error?.code||'unknown_reason';
     const reason=/^[a-z0-9_]{1,100}$/i.test(code)?code:'unknown_reason';
     const message=`ChatGPT did not apply the additional instruction (${reason}). The original answer continues.`;
     this.failures.push(message);this.pending=false;
     if(this.ack){clearTimeout(this.ack.timer);this.ack.reject(Error(message));this.ack=null;}
     if(this.currentCompleted)this.finish();
    }else if(e.type==='response.steer.pending'){
     this.fail(Error('ChatGPT needs an unsupported tool result before it can apply this instruction.'));
    }else if(e.type==='response.completed'){
     if(e.response.id!==this.id)return;
     this.response={...e.response,output:e.response.output?.length?e.response.output:[...this.items.entries()].sort((a,b)=>a[0]-b[0]).map(([,item])=>item)};this.currentCompleted=true;
     if(!this.pending&&!this.ack)this.finish();
    }else if(e.type==='response.incomplete'){
     if(e.response?.incomplete_details?.reason!=='steered')this.fail(Error('ChatGPT did not finish the answer. No request was retried.'));
    }else if(e.type==='response.failed'||e.type==='error'){
     this.fail(Error(providerError(e.response||e,this.ws.statusCode||400)));
    }
   }catch(error){this.fail(error);}
  });
  if(signal.aborted)this.abort();
 }
 captureFiles(text){
  try{
   const value=JSON.parse(text.trim().replace(/^```(?:json)?\s*/,'').replace(/\s*```$/,''));
   if(Array.isArray(value.charts)&&value.charts.length&&value.charts.length<=3&&JSON.stringify(value.charts).length<=50000)this.chartSnapshot={revision:this.responseRevision,charts:value.charts};
   if(Array.isArray(value.files)&&value.files.length&&value.files.length<=4&&value.files.every(file=>file&&typeof file.name==='string'&&typeof file.content==='string')&&value.files.reduce((n,file)=>n+file.content.length,0)<=60000)this.artifactSnapshot={revision:this.responseRevision,files:value.files};
  }catch{} // A partial streamed document is never offered as a finished file.
 }
 saveProgress(key,text){if(!this.progressTimes.has(key))this.progressTimes.set(key,Date.now());this.progressEntries.set(key,text);}
 timeline(){return [...this.progressEntries].map(([id,text])=>({id,text,at:this.progressTimes.get(id)}));}
 async steer(text){
  await this.ready;
  if(this.done||!this.id)throw Error('The answer has already finished. Send this as a new message.');
  if(this.ack)throw Error('Wait for the previous instruction to be accepted.');
  const statusOnly=/^(?:(?:how(?:['’]s| is) (?:it|that|the (?:summary|file|document|task)) going)|(?:any (?:update|updates|progress))|(?:what(?:['’]s| is) (?:the )?(?:status|progress))|(?:are you (?:done|finished)(?: yet)?))[?.! ]*$/i.test(text.trim());
  if(!statusOnly)this.artifactRevision++;
  return new Promise((resolve,reject)=>{
   const timer=setTimeout(()=>this.fail(Error('ChatGPT did not confirm the instruction. It was not retried.')),15000);
   this.ack={resolve,reject,timer};
   this.ws.send(JSON.stringify({type:'response.steer',previous_response_id:this.id,input:`Additional user message: ${text}\nContinue the original task with this update. Keep the required JSON response format. Start the successor output with the updates array. If the user asks about progress, answer that question briefly and honestly in updates, without inventing tool actions or claiming completion, then continue producing the requested deliverable. Do not silently omit a status question. Earlier output during this active turn may not have been shown to the user. Return the complete requested deliverable, complete charts data and complete files in this final JSON, including when answering a status question. Never claim a file is attached in a previous message of this active turn. A status question does not replace the original deliverable.`}));
  });
 }
 finish(){if(this.done)return;this.done=true;this.cleanup();this.resolve(this.response);}
 fail(error){
  if(this.done)return;this.done=true;this.readyReject(error);
  if(this.ack){clearTimeout(this.ack.timer);this.ack.reject(error);this.ack=null;}
  this.cleanup();this.reject(error);
 }
 cleanup(){this.signal.removeEventListener('abort',this.abort);this.ws.close();}
}

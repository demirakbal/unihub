// Bound memory/provider load while independent Brain documents overlap. Ordinary
// tutor turns remain exclusive; Pause owns and cancels each job separately.
export class BrainAnalysisQueue {
 constructor(limit=3){this.limit=limit;this.running=0;this.waiting=[];this.controllers=new Set();}
 get size(){return this.controllers.size;}
 abortAll(){for(const controller of this.controllers)controller.abort();}
 async run(signal,onProgress,work){
  const controller=new AbortController(),combined=AbortSignal.any([signal,controller.signal]);
  this.controllers.add(controller);let entered=false,cancel;
  try{
   await new Promise((resolve,reject)=>{
    const ticket={cancelled:false,enter:()=>{if(ticket.cancelled)return;entered=true;this.running++;combined.removeEventListener('abort',cancel);resolve();}};
    cancel=()=>{ticket.cancelled=true;reject(combined.reason);};
    if(combined.aborted){cancel();return;}
    combined.addEventListener('abort',cancel,{once:true});
    if(this.running<this.limit)ticket.enter();else{this.waiting.push(ticket);onProgress({phase:'waiting-for-analysis-slot',running:this.running});}
   });
   combined.throwIfAborted();return await work(combined);
  }finally{
   combined.removeEventListener('abort',cancel);this.controllers.delete(controller);
   if(entered){this.running--;while(this.waiting.length){const next=this.waiting.shift();if(!next.cancelled){next.enter();break;}}}
  }
 }
}

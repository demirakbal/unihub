// Online estimates, not a claim of a globally optimal provider concurrency.
// Compare saturated output throughput at 3/6/10/20. Never use cached results,
// errors or cancelled work as evidence to increase pressure.
export class BrainThroughput {
 constructor(){this.levels=[3,6,10,20];this.index=0;this.limit=3;this.active=0;this.generation=0;this.samples=[];this.trials=[];this.stopped=false;}
 begin(){this.active++;return {generation:this.generation,saturated:this.active>=this.limit};}
 finish(ticket,{durationMs=0,output=0,status=200,paused=false}={}){
  this.active=Math.max(0,this.active-1);
  if(paused)return;
  if(status===429||status===503){this.limit=Math.max(1,Math.floor(this.limit/2));this.stopped=true;this.generation++;this.samples=[];this.trials.push({limit:this.limit,reason:'provider-backpressure'});return;}
  if(this.stopped||ticket.generation!==this.generation||!ticket.saturated||status!==200||durationMs<100||output<=0)return;
  this.samples.push({durationMs,output});
  if(this.samples.length<Math.max(6,this.limit*2))return;
  const rate=this.limit*this.samples.reduce((n,s)=>n+s.output,0)/this.samples.reduce((n,s)=>n+s.durationMs,0);
  const previous=this.trials.at(-1);
  this.trials.push({limit:this.limit,estimatedOutputPerSecond:rate*1000,samples:this.samples.length});
  if(previous&&rate*1000<previous.estimatedOutputPerSecond*1.1){
   this.limit=previous.limit;this.stopped=true;
  }else if(this.index<this.levels.length-1)this.limit=this.levels[++this.index];
  else this.stopped=true;
  this.generation++;this.samples=[];
 }
 snapshot(){return {limit:this.limit,active:this.active,samples:this.samples.length,stopped:this.stopped,trials:this.trials.map(x=>({...x}))};}
}

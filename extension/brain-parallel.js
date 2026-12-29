export const BRAIN_CONCURRENCY=3;
// Finish/checkpoint in-flight documents before surfacing an error. Never start
// additional work after Pause or failure, and never publish a partial build.
export async function mapBrainWork(items,work,{signal,concurrency=BRAIN_CONCURRENCY,weight=()=>1,maxWeight=Infinity}={}){
 let next=0,failure,running=0,used=0;const results=new Array(items.length);
 await new Promise(resolve=>{
  function pump(){
   const requested=typeof concurrency==='function'?concurrency():concurrency;
   const limit=Math.max(1,Math.min(20,Math.floor(requested)||1));
   while(!failure&&!signal?.aborted&&next<items.length&&running<limit){
    const cost=Math.min(maxWeight,Math.max(1,Number(weight(items[next]))||1));
    if(running&&used+cost>maxWeight)break;
    const index=next++;running++;used+=cost;
    Promise.resolve().then(()=>work(items[index],index)).then(value=>{results[index]=value;},error=>{if(!failure||error.code==='BRAIN_STOP_UNCONFIRMED'||failure.name==='AbortError')failure=error;}).finally(()=>{running--;used-=cost;pump();});
   }
   if(!running&&(failure||signal?.aborted||next===items.length))resolve();
  }
  pump();
 });
 if(failure)throw failure;signal?.throwIfAborted();return results;
}

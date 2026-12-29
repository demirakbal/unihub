// Report provider usage by unique durable request receipt. Reasoning is part of
// output usage, not an additional quantity to add to the total. This is not a bill.
export function summarizeBrainUsage(records){
 const report={requests:0,inputTokens:0,outputTokens:0,reasoningTokens:0,totalTokens:0,unreportedRequests:0,stages:{},notice:'Provider-reported tokens for unique completed receipts, including recovered requests. Reasoning is included in output. Cached-input billing and wall-clock build duration are separate.'};
 const seen=new Set();
 for(const r of records){
  if(r.status!=='completed'||r.stage?.startsWith('Desktop '))continue;
  const key=r.transportTiming?.jobId||JSON.stringify([r.at,r.material,r.stage,r.providerUsage]);if(seen.has(key))continue;seen.add(key);
  const stage=Object.hasOwn(report.stages,r.stage||'other')?report.stages[r.stage||'other']:{requests:0,inputTokens:0,outputTokens:0,reasoningTokens:0};
  report.requests++;stage.requests++;
  if(!r.providerUsage)report.unreportedRequests++;
  for(const name of ['inputTokens','outputTokens','reasoningTokens']){const n=r.providerUsage?.[name];if(Number.isFinite(n)&&n>=0){report[name]+=n;stage[name]+=n;}}
  Object.defineProperty(report.stages,r.stage||'other',{value:stage,enumerable:true,configurable:true,writable:true});
 }
 report.totalTokens=report.inputTokens+report.outputTokens;return report;
}
